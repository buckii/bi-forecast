// Loading one year of revenue by client, and the per-year summary: the server's copy of the new-versus-existing
// rule in src/lib/yearly-revenue.js.

const QuickBooksService = require('./quickbooks.js')
const RevenueCalculator = require('./revenue-calculator.js')
const { REVENUE_CATEGORIES, buildYearlyRevenue } = require('./yearly-revenue.js')

const ZERO_TOLERANCE = 0.5

const roundCents = (amount) => Math.round(amount * 100) / 100
const sum = (amounts) => roundCents(amounts.reduce((total, amount) => total + amount, 0))

/** One calendar year's Profit and Loss by client, as the Revenue by Year page receives it. */
async function loadYearlyRevenue(company, year) {
  const calculator = new RevenueCalculator(company._id)
  const [report] = await Promise.all([
    new QuickBooksService(company._id).getProfitAndLossByCustomer(String(year)),
    calculator.loadClientAliases(),
  ])

  return {
    year: Number(year),
    ...buildYearlyRevenue(report, {
      overrides: company.settings?.revenueCategoryOverrides || {},
      resolveClientName: (name) => calculator.resolveClientName(name),
    }),
    reportBasis: report.Header?.ReportBasis || null,
    fetchedAt: new Date().toISOString(),
  }
}

/** A client is existing when it brought in at least half a dollar the calendar year before, and new otherwise. */
function classifyClients(yearData, priorYearData) {
  const priorClients = new Set(
    priorYearData.clients
      .filter((client) => client.total >= ZERO_TOLERANCE)
      .map((client) => client.client.toLowerCase()),
  )
  return yearData.clients.map((client) => ({
    ...client,
    status: priorClients.has(client.client.toLowerCase()) ? 'existing' : 'new',
  }))
}

/** One year's totals, by revenue type and by new, existing and unattributed clients, with each client tagged. */
function summarizeYear(yearData, priorYearData) {
  const clients = classifyClients(yearData, priorYearData)
  const ofStatus = (status) => clients.filter((client) => client.status === status)
  const group = (members) => ({ count: members.length, total: sum(members.map((client) => client.total)) })
  const newClients = group(ofStatus('new'))
  const existingClients = group(ofStatus('existing'))

  return {
    year: yearData.year,
    total: yearData.total,
    quickBooksTotal: yearData.quickBooksTotal,
    byType: Object.fromEntries(
      REVENUE_CATEGORIES.map((category) => [
        category,
        sum(yearData.accounts.filter((account) => account.category === category).map((account) => account.total)),
      ]),
    ),
    newClients,
    existingClients,
    // The remainder, so sub-dollar clients the report drops still count toward the year's total.
    unattributed: roundCents(yearData.total - newClients.total - existingClients.total),
    clients: clients.map(({ client, total, status }) => ({ client, total, status })),
  }
}

module.exports = { classifyClients, loadYearlyRevenue, summarizeYear }
