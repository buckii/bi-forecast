// Where a client's revenue starts and ends in the table.

import { hasAmount } from './client-totals.js'
import { columnKeyFor } from './month-keys.js'

/**
 * The columns holding a client's first and last number. The invoice dates cover all time, so a range that starts
 * after the client did, or stops before they did, marks nothing on that side. Nor does an end with more to come.
 * @param {{months: Record<string, number>}} row with every revenue type included
 * @param {{first: string, last: string, hasPlannedRevenue: boolean}|undefined} invoiceDates none if never invoiced
 * @returns {{first: string|null, last: string|null}}
 */
export function tenureColumns(row, invoiceDates, groupBy) {
  const columns = Object.keys(row.months)
    .filter((columnKey) => hasAmount(row.months[columnKey]))
    .sort()
  if (!invoiceDates || !columns.length) return { first: null, last: null }

  const first = columns[0]
  const last = columns.at(-1)
  const invoicedEarlier = columnKeyFor(invoiceDates.first.slice(0, 7), groupBy) < first
  const invoicedLater = columnKeyFor(invoiceDates.last.slice(0, 7), groupBy) > last
  return {
    first: invoicedEarlier ? null : first,
    last: invoicedLater || invoiceDates.hasPlannedRevenue ? null : last,
  }
}
