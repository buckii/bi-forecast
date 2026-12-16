// Rows of `{ [labelField]: string, months: { [columnKey]: number }, total: number }`, shared by the
// Revenue by Client and Expenses by Vendor tables. A column key is 'YYYY-MM', or 'YYYY' when grouped by year.

const MONTH_KEY = /^\d{4}-\d{2}$/
const COLUMN_KEY = /^\d{4}(-\d{2})?$/

export function isMonthKey(value) {
  return MONTH_KEY.test(value)
}

export function isColumnKey(value) {
  return COLUMN_KEY.test(value)
}

/**
 * Sort by the label field, 'amount' (the row total) or a column key. Ties fall back to the label,
 * so rows with the same amount stay in a predictable order.
 */
export function sortMonthlyRows(rows, sortBy, direction, labelField) {
  const sign = direction === 'desc' ? -1 : 1
  const value = (row) => (isColumnKey(sortBy) ? row.months[sortBy] || 0 : row.total)
  const byLabel = (first, second) => first[labelField].localeCompare(second[labelField])

  return [...rows].sort((first, second) => {
    if (sortBy === labelField) return sign * byLabel(first, second)
    return sign * (value(first) - value(second)) || byLabel(first, second)
  })
}

/** The sum of each row's total and every total above it, in the order given. */
export function runningTotals(rows) {
  let sum = 0
  return rows.map((row) => (sum += row.total))
}

/** @returns {{columnTotals: Record<string, number>, grandTotal: number}} */
export function monthlyTotals(rows, columnKeys) {
  const columnTotals = Object.fromEntries(
    columnKeys.map((columnKey) => [columnKey, rows.reduce((sum, row) => sum + (row.months[columnKey] || 0), 0)]),
  )
  const grandTotal = rows.reduce((sum, row) => sum + row.total, 0)
  return { columnTotals, grandTotal }
}
