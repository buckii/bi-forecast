// Every client's first and last invoice date, and whether more revenue is planned, for the highlights on
// Revenue by Client.

const { createHandler } = require('./utils/handler.js')
const { monthStartString } = require('./utils/dates.js')
const {
  clientInvoiceDates,
  clientsWithPlans,
  parseTransactionListReport,
} = require('./services/client-invoice-dates.js')
const { loadYearTransactions } = require('./services/month-transactions.js')
const RevenueCalculator = require('./services/revenue-calculator.js')

exports.handler = createHandler({ errorMessage: 'Failed to get client invoice dates' }, async ({ company }) => {
  const calculator = new RevenueCalculator(company._id)
  const currentMonth = monthStartString(new Date()).slice(0, 7)
  const thisYear = Number(currentMonth.slice(0, 4))

  const [report, months, nextYearMonths, openDeals] = await Promise.all([
    calculator.qbo.getTransactionList('Invoice'),
    loadYearTransactions(company._id, String(thisYear)),
    loadYearTransactions(company._id, String(thisYear + 1)),
    calculator.pipedrive.getOpenDeals(),
    calculator.loadClientAliases(),
  ])

  const resolveClientName = (name) => calculator.resolveClientName(name)
  const dates = clientInvoiceDates(parseTransactionListReport(report), resolveClientName)
  const planned = clientsWithPlans([...months, ...nextYearMonths], openDeals, currentMonth, resolveClientName)

  return {
    clients: Object.fromEntries(
      Object.entries(dates).map(([client, { first, last }]) => [
        client,
        { first, last, hasPlannedRevenue: planned.has(client) },
      ]),
    ),
  }
})
