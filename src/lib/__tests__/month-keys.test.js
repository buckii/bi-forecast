import { describe, expect, it } from 'vitest'
import {
  isSelectableMonth,
  lastDateOfMonth,
  monthSpan,
  monthsBetween,
  shiftMonth,
  twoQuarterPeriod,
  yearRanges,
} from '../month-keys.js'

describe('shiftMonth', () => {
  it('crosses a year boundary in both directions', () => {
    expect(shiftMonth('2026-11', 3)).toBe('2027-02')
    expect(shiftMonth('2026-02', -3)).toBe('2025-11')
  })

  it('lands on December rather than month zero', () => {
    expect(shiftMonth('2027-01', -1)).toBe('2026-12')
  })
})

describe('monthSpan', () => {
  it('counts both ends', () => {
    expect(monthSpan('2026-01', '2026-12')).toBe(12)
    expect(monthSpan('2026-09', '2026-09')).toBe(1)
    expect(monthSpan('2026-11', '2027-01')).toBe(3)
  })
})

describe('monthsBetween', () => {
  it('lists every month across a year boundary', () => {
    expect(monthsBetween('2026-11', '2027-02')).toEqual(['2026-11', '2026-12', '2027-01', '2027-02'])
  })

  it('is empty when the end comes first', () => {
    expect(monthsBetween('2026-05', '2026-04')).toEqual([])
  })
})

describe('twoQuarterPeriod', () => {
  const period = (year, month, day) => twoQuarterPeriod(new Date(year, month - 1, day))

  it('holds the previous quarter until the middle of the current one', () => {
    expect(period(2026, 2, 14)).toEqual({ start: '2025-10', end: '2026-03' })
    expect(period(2026, 2, 15)).toEqual({ start: '2026-01', end: '2026-06' })
  })

  it('moves forward on the 15th of each quarter’s middle month', () => {
    expect(period(2026, 5, 14)).toEqual({ start: '2026-01', end: '2026-06' })
    expect(period(2026, 5, 15)).toEqual({ start: '2026-04', end: '2026-09' })
    expect(period(2026, 8, 15)).toEqual({ start: '2026-07', end: '2026-12' })
  })

  it('crosses the year in both directions', () => {
    expect(period(2026, 11, 15)).toEqual({ start: '2026-10', end: '2027-03' })
    expect(period(2027, 1, 1)).toEqual({ start: '2026-10', end: '2027-03' })
  })

  it('keeps at least a month and a half on each side of today', () => {
    expect(period(2026, 9, 29)).toEqual({ start: '2026-07', end: '2026-12' })
    expect(period(2026, 4, 1)).toEqual({ start: '2026-01', end: '2026-06' })
  })
})

describe('yearRanges', () => {
  const today = new Date(2026, 11, 15)

  it('covers whole years around this one, and All Years from the first year through this one', () => {
    expect(yearRanges(2009, today)).toEqual([
      { label: 'N + 2 · 2026–2028', start: '2026-01', end: '2028-12' },
      { label: 'N - 2 · 2024–2026', start: '2024-01', end: '2026-12' },
      { label: 'N - 4 · 2022–2026', start: '2022-01', end: '2026-12' },
      { label: 'All Years · 2009–2026', start: '2009-01', end: '2026-12' },
    ])
  })

  it('leaves out All Years until the company has a first year', () => {
    expect(yearRanges(undefined, today)).toHaveLength(3)
  })
})

describe('isSelectableMonth', () => {
  const thisYear = new Date().getFullYear()

  it('reaches two years ahead and no further', () => {
    expect(isSelectableMonth(`${thisYear + 2}-12`)).toBe(true)
    expect(isSelectableMonth(`${thisYear + 3}-01`)).toBe(false)
  })

  it('rejects a half-typed year and a missing value', () => {
    expect(isSelectableMonth('0020-01')).toBe(false)
    expect(isSelectableMonth(undefined)).toBe(false)
  })
})

describe('lastDateOfMonth', () => {
  it('knows leap years', () => {
    expect(lastDateOfMonth('2028-02')).toBe('2028-02-29')
    expect(lastDateOfMonth('2026-12')).toBe('2026-12-31')
  })
})
