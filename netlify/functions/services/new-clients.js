// Splitting a client's revenue into new and existing: the first 12 months from its first invoice or sales
// receipt are new, and everything after is existing.

const { shiftMonth } = require('../utils/month-keys.js')
const { loadWithinBudget } = require('./client-revenue.js')

const NEW_CLIENT_MONTHS = 12
// A client counts as new in a year when it is still new at the end of June, so for at least six of its months.
const COUNTED_AS_NEW_THROUGH = '06'
const REPORTS_IN_FLIGHT = 2

/**
 * The month each client was first billed. Sub-customers count toward their parent, the way the Profit and Loss
 * groups them, and keys are lowercase because it also merges names ignoring case.
 * @param {{TxnDate: string, TotalAmt: number, CustomerRef: {name: string}}[]} sales invoices and sales receipts
 * @param {(name: string) => string} resolveClientName
 * @returns {Map<string, string>} 'YYYY-MM' by client
 */
function firstBilledMonths(sales, resolveClientName) {
  const months = new Map()
  for (const { TxnDate, TotalAmt, CustomerRef } of sales) {
    if (!(TotalAmt > 0) || !CustomerRef.name) continue
    const key = resolveClientName(CustomerRef.name.split(':')[0]).toLowerCase()
    const month = TxnDate.slice(0, 7)
    if (!months.has(key) || month < months.get(key)) months.set(key, month)
  }
  return months
}

/**
 * The year's clients with `newRevenue`, the part of `total` from their first 12 months, and the one `status` they
 * count under. A client never billed before counts as new.
 * @param {{client: string, total: number}[]} clients
 * @param {number} year
 * @param {Map<string, string>} startMonths from firstBilledMonths
 * @param {(month: string) => Promise<{client: string, total: number}[]>} loadClientsThrough the same year's clients,
 *   counting only January through `month`
 */
async function splitNewRevenue(clients, year, startMonths, loadClientsThrough) {
  const lastNewMonth = (client) => {
    const start = startMonths.get(client.toLowerCase())
    return start ? shiftMonth(start, NEW_CLIENT_MONTHS - 1) : `${year}-12`
  }
  const endsDuringYear = (month) => month >= `${year}-01` && month < `${year}-12`

  const splitMonths = [...new Set(clients.map(({ client }) => lastNewMonth(client)).filter(endsDuringYear))]
  const { loaded } = await loadWithinBudget(splitMonths, loadClientsThrough, {
    budgetMs: Infinity,
    concurrency: REPORTS_IN_FLIGHT,
  })

  const newRevenueOf = ({ client, total }) => {
    const month = lastNewMonth(client)
    if (month < `${year}-01`) return 0
    if (!endsDuringYear(month)) return total
    return loaded[month].find((entry) => entry.client.toLowerCase() === client.toLowerCase())?.total ?? 0
  }

  return clients.map((client) => ({
    ...client,
    newRevenue: newRevenueOf(client),
    status: lastNewMonth(client.client) >= `${year}-${COUNTED_AS_NEW_THROUGH}` ? 'new' : 'existing',
  }))
}

module.exports = { firstBilledMonths, splitNewRevenue }
