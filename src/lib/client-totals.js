// Grouping transactions by client. The drill-down's Clients tab and the monthly client summary both
// group through here, so a client lands on the same row in each.

import { columnKeyFor } from './month-keys.js'

// Matches the page, which leaves a cell under half a dollar blank.
const ZERO_TOLERANCE = 0.5

export const hasAmount = (amount) => Math.abs(amount || 0) >= ZERO_TOLERANCE

/**
 * Invoices carry the raw QuickBooks name and journal entries the matched primary name, so the
 * alias-resolved name is what puts a revenue shift on the same row as the client's invoices.
 */
export function clientName(transaction) {
  return transaction.clientNormalized || transaction.customer || 'Unknown Client'
}

/** @returns {{client: string, total: number}[]} */
export function totalsByClient(transactions, enabledTypes) {
  const totals = new Map()

  for (const transaction of transactions) {
    if (!enabledTypes[transaction.type]) continue
    const name = clientName(transaction)
    totals.set(name, (totals.get(name) || 0) + (transaction.amount || 0))
  }

  return [...totals].map(([client, total]) => ({ client, total }))
}

/**
 * One row per client with an amount per month, or per year when `groupBy` is 'year'. A client whose
 * every column nets to zero is dropped; a shift that nets to zero across columns still shows.
 *
 * @param {Record<string, object[]>} transactionsByMonth
 * @returns {{client: string, months: Record<string, number>, total: number}[]}
 */
export function monthlyClientRows(transactionsByMonth, monthKeys, enabledTypes, groupBy = 'month') {
  const rows = new Map()

  for (const monthKey of monthKeys) {
    const columnKey = columnKeyFor(monthKey, groupBy)
    for (const { client, total } of totalsByClient(transactionsByMonth[monthKey] || [], enabledTypes)) {
      const row = rows.get(client) || { client, months: {}, total: 0 }
      row.months[columnKey] = (row.months[columnKey] || 0) + total
      row.total += total
      rows.set(client, row)
    }
  }

  return [...rows.values()].filter((row) => Object.values(row.months).some(hasAmount))
}
