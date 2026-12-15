// Arithmetic on 'YYYY-MM' month keys. Pure strings, so no timezone can move a month.

import { isMonthKey } from './monthly-rows.js'

// The expenses-by-vendor endpoint takes at most this many months.
export const MAX_EXPENSE_MONTHS = 24

// The floor for a range, so a half-typed year like 0020 is ignored.
const EARLIEST_MONTH = '2000-01'
const YEARS_FORWARD = 2

/** The first and last months a range can use. */
export function monthBounds(today = new Date()) {
  return { earliest: EARLIEST_MONTH, latest: `${today.getFullYear() + YEARS_FORWARD}-12` }
}

export function isSelectableMonth(value) {
  const { earliest, latest } = monthBounds()
  return isMonthKey(value) && value >= earliest && value <= latest
}

/** The table column a month belongs to: itself, or its year. */
export function columnKeyFor(monthKey, groupBy) {
  return groupBy === 'year' ? monthKey.slice(0, 4) : monthKey
}

/** The distinct columns for a list of months, in order. */
export function columnKeysFor(monthKeys, groupBy) {
  return [...new Set(monthKeys.map((monthKey) => columnKeyFor(monthKey, groupBy)))]
}

export function firstDateOfMonth(monthKey) {
  return `${monthKey}-01`
}

export function lastDateOfMonth(monthKey) {
  const [year, month] = monthKey.split('-').map(Number)
  return `${monthKey}-${new Date(year, month, 0).getDate()}`
}

/** Whole-year ranges around this year. All Years needs the company's first year. */
export function yearRanges(firstYear, today = new Date()) {
  const thisYear = today.getFullYear()
  const range = (name, start, end) => ({
    label: `${name} · ${start}–${end}`,
    start: `${start}-01`,
    end: `${end}-12`,
  })
  return [
    range('N + 2', thisYear, thisYear + 2),
    range('N - 2', thisYear - 2, thisYear),
    range('N - 4', thisYear - 4, thisYear),
    ...(firstYear ? [range('All Years', firstYear, thisYear)] : []),
  ]
}

export function shiftMonth(monthKey, offset) {
  const [year, month] = monthKey.split('-').map(Number)
  const index = year * 12 + (month - 1) + offset
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`
}

/** Months from start through end, counting both. */
export function monthSpan(startMonth, endMonth) {
  const [startYear, startMonthNumber] = startMonth.split('-').map(Number)
  const [endYear, endMonthNumber] = endMonth.split('-').map(Number)
  return (endYear - startYear) * 12 + (endMonthNumber - startMonthNumber) + 1
}

/** Every month key from start through end, inclusive. */
export function monthsBetween(startMonth, endMonth) {
  return Array.from({ length: Math.max(0, monthSpan(startMonth, endMonth)) }, (_, index) =>
    shiftMonth(startMonth, index),
  )
}

// The window moves forward once today is this far into a quarter: the 15th of its middle month.
const SHIFT_MONTH_IN_QUARTER = 1
const SHIFT_DAY = 15

/**
 * Two quarters around `today` that keep at least a month and a half on each side of it: the previous
 * and current quarter until the middle of the current one, then the current and next.
 */
export function twoQuarterPeriod(today = new Date()) {
  const month = today.getMonth()
  const monthInQuarter = month % 3
  const pastMidQuarter =
    monthInQuarter > SHIFT_MONTH_IN_QUARTER ||
    (monthInQuarter === SHIFT_MONTH_IN_QUARTER && today.getDate() >= SHIFT_DAY)

  const currentQuarterStart = `${today.getFullYear()}-${String(month - monthInQuarter + 1).padStart(2, '0')}`
  const start = pastMidQuarter ? currentQuarterStart : shiftMonth(currentQuarterStart, -3)
  return { start, end: shiftMonth(start, 5) }
}
