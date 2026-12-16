// Loading one year of revenue by client, and the per-year summary: the server's copy of summarizeYear in
// src/lib/yearly-revenue.js.

const { parseTransactionListReport } = require('./client-invoice-dates.js')
const { firstBilledMonths, splitNewRevenue } = require('./new-clients.js')
const QuickBooksService = require('./quickbooks.js')
const RevenueCalculator = require('./revenue-calculator.js')
const { REVENUE_CATEGORIES, buildYearlyRevenue } = require('./yearly-revenue.js')

const roundCents = (amount) => Math.round(amount * 100) / 100
const sum = (amounts) => roundCents(amounts.reduce((total, amount) => total + amount, 0))

/** One calendar year's Profit and Loss by client, as the Revenue by Year page receives it. */
async function loadYearlyRevenue(company, year) {
  const qbo = new QuickBooksService(company._id)
  const calculator = new RevenueCalculator(company._id)
  const [report, invoices] = await Promise.all([
    qbo.getProfitAndLossByCustomer(String(year)),
    qbo.getTransactionList('Invoice'),
    calculator.loadClientAliases(),
  ])
  // Asked for second to stay under ten requests at once (the page loads four years together)
  const salesReceipts = await qbo.getTransactionList('SalesReceipt')

  const resolveClientName = (name) => calculator.resolveClientName(name)
  const yearly = buildYearlyRevenue(report, {
    overrides: company.settings?.revenueCategoryOverrides || {},
    resolveClientName,
  })
  const startMonths = firstBilledMonths(
    [invoices, salesReceipts].flatMap(parseTransactionListReport),
    resolveClientName,
  )
  const clients = await splitNewRevenue(yearly.clients, Number(year), startMonths, async (month) => {
    const partialReport = await qbo.getProfitAndLossByCustomer(String(year), month)
    return buildYearlyRevenue(partialReport, { resolveClientName }).clients
  })

  return {
    year: Number(year),
    ...yearly,
    clients,
    reportBasis: report.Header?.ReportBasis || null,
    fetchedAt: new Date().toISOString(),
  }
}

/** One year's totals, by revenue type and by new, existing and unattributed clients, with each client tagged. */
function summarizeYear(yearData) {
  const { clients } = yearData
  const countOf = (status) => clients.filter((client) => client.status === status).length
  const newRevenue = sum(clients.map((client) => client.newRevenue))
  const existingRevenue = sum(clients.map((client) => client.total - client.newRevenue))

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
    newClients: { count: countOf('new'), total: newRevenue },
    existingClients: { count: countOf('existing'), total: existingRevenue },
    // The remainder, so sub-dollar clients the report drops still count toward the year's total.
    unattributed: roundCents(yearData.total - newRevenue - existingRevenue),
    clients: clients.map(({ client, total, newRevenue: fromFirstYear, status }) => ({
      client,
      total,
      new_revenue: fromFirstYear,
      status,
    })),
  }
}

module.exports = { loadYearlyRevenue, summarizeYear }
