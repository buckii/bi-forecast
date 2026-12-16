const { clientName } = require('./client-revenue.js')
const { customerName } = require('./qb-records.js')

/**
 * Each client's first and last invoice date, under the name its Revenue by Client row uses. Invoices for
 * nothing, which includes voided ones, do not count as work.
 * @param {{TxnDate: string, TotalAmt: number, CustomerRef: {name: string}}[]} invoices
 * @param {(name: string) => string} resolveClientName
 * @returns {Record<string, {first: string, last: string}>}
 */
function clientInvoiceDates(invoices, resolveClientName) {
  const datesByClient = new Map()

  for (const invoice of invoices) {
    if (!(invoice.TotalAmt > 0)) continue
    const client = resolveClientName(customerName(invoice))
    const date = invoice.TxnDate
    const dates = datesByClient.get(client) || { first: date, last: date }
    if (date < dates.first) dates.first = date
    if (date > dates.last) dates.last = date
    datesByClient.set(client, dates)
  }

  return Object.fromEntries(datesByClient)
}

// What a current month holds that has not happened yet. Its invoices and journal entries have.
const STILL_AHEAD = ['delayedCharges', 'monthlyRecurring', 'wonUnscheduled', 'weightedSales']

/**
 * Clients with more revenue to come: anything after the current month, anything in it not yet billed, or any
 * open deal, whatever its odds or dates.
 * @param {{month: string, transactions: Record<string, object[]>}[]} months as loadYearTransactions returns them
 * @param {{orgName: string}[]} openDeals
 * @param {string} currentMonth 'YYYY-MM'
 * @param {(name: string) => string} resolveClientName
 * @returns {Set<string>}
 */
function clientsWithPlans(months, openDeals, currentMonth, resolveClientName) {
  const planned = months.flatMap(({ month, transactions }) => {
    if (month < currentMonth) return []
    const components = month === currentMonth ? STILL_AHEAD : Object.keys(transactions)
    return components.flatMap((component) => transactions[component] || [])
  })

  return new Set([
    ...planned.filter((transaction) => transaction.amount > 0).map(clientName),
    ...openDeals.filter((deal) => deal.orgName).map((deal) => resolveClientName(deal.orgName)),
  ])
}

/** The rows of a TransactionList report asked for with tx_date, name and subt_nat_amount. */
function parseTransactionListReport(report) {
  if (!Array.isArray(report?.Columns?.Column)) throw new Error('Unexpected QuickBooks transaction list')

  const invoices = []
  const addRows = (rows = []) => {
    for (const row of rows) {
      if (row.Rows) addRows(row.Rows.Row)
      if (row.type !== 'Data') continue
      const [date, name, amount] = row.ColData.map((column) => column.value)
      invoices.push({ TxnDate: date, TotalAmt: Number(amount) || 0, CustomerRef: { name } })
    }
  }
  addRows(report.Rows?.Row)
  return invoices
}

module.exports = { clientInvoiceDates, clientsWithPlans, parseTransactionListReport }
