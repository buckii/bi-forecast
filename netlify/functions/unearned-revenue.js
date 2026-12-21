// Every unearned revenue line, past and scheduled, netted per client so leftovers show up before the books close.
const { createHandler } = require('./utils/handler.js')
const RevenueCalculator = require('./services/revenue-calculator.js')
const { isUnearnedAccountName } = require('./services/qb-accounts.js')
const { buildUnearnedLedger, clientFromAccountName, parseGeneralLedger } = require('./services/unearned-ledger.js')
const { todayString } = require('./utils/dates.js')

// Far enough ahead to take in every scheduled recognition.
const YEARS_AHEAD = 10

exports.handler = createHandler({ errorMessage: 'Failed to load unearned revenue' }, async ({ company }) => {
  const calculator = new RevenueCalculator(company._id)
  const { qbo } = calculator
  const today = todayString()

  const accounts = (await qbo.getAllLiabilityAccounts()).filter((account) => isUnearnedAccountName(account.Name))
  if (!accounts.length) return { summary: null, clients: [], fetchedAt: new Date().toISOString() }

  const endDate = `${Number(today.slice(0, 4)) + YEARS_AHEAD}-12-31`
  const [report] = await Promise.all([
    qbo.getGeneralLedger(
      accounts.map((account) => account.Id),
      endDate,
    ),
    calculator.loadClientAliases(),
    calculator.loadClientNames(),
  ])

  const subAccounts = accounts.filter((account) => account.SubAccount)
  const subAccountIds = new Set(subAccounts.map((account) => account.Id))
  // A client with its own sub-account is a known name, so the same name on a parent-account line finds it too.
  subAccounts.forEach((account) => calculator.registerClientName(clientFromAccountName(account.Name)))
  const isSubAccount = (line) => subAccountIds.has(line.accountId)
  const clientFor = (line) => {
    const accountClient = isSubAccount(line) ? clientFromAccountName(line.accountName) : null
    return accountClient
      ? calculator.resolveClientName(accountClient)
      : calculator.matchClientFromText(line.description)
  }

  return {
    ...buildUnearnedLedger(parseGeneralLedger(report), { clientFor, today, isSubAccount }),
    fetchedAt: new Date().toISOString(),
  }
})
