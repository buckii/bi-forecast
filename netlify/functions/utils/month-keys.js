// Arithmetic on 'YYYY-MM' month keys, the server's copy of src/lib/month-keys.js.

const MONTH_KEY = /^\d{4}-(0[1-9]|1[0-2])$/

function shiftMonth(monthKey, offset) {
  const [year, month] = monthKey.split('-').map(Number)
  const index = year * 12 + (month - 1) + offset
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`
}

/** Months from start through end, counting both. */
function monthSpan(startMonth, endMonth) {
  const [startYear, startMonthNumber] = startMonth.split('-').map(Number)
  const [endYear, endMonthNumber] = endMonth.split('-').map(Number)
  return (endYear - startYear) * 12 + (endMonthNumber - startMonthNumber) + 1
}

function monthsBetween(startMonth, endMonth) {
  return Array.from({ length: Math.max(0, monthSpan(startMonth, endMonth)) }, (_, index) =>
    shiftMonth(startMonth, index),
  )
}

const isMonthKey = (value) => typeof value === 'string' && MONTH_KEY.test(value)

module.exports = { isMonthKey, monthSpan, monthsBetween, shiftMonth }
