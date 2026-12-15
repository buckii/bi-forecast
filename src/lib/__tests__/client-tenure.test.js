import { describe, expect, it } from 'vitest'
import { tenureColumns } from '../client-tenure.js'

const dates = { first: '2014-03-10', last: '2020-11-02', hasPlannedRevenue: false }
const row = (months) => ({ months })

describe('tenureColumns', () => {
  it('finds the first and last year with a number, across a gap', () => {
    expect(tenureColumns(row({ 2014: 100, 2017: 50, 2020: 75 }), dates, 'year')).toEqual({
      first: '2014',
      last: '2020',
    })
  })

  it('finds the exact months when grouped by month', () => {
    const months = { '2014-03': 100, '2020-11': 75 }
    expect(tenureColumns(row(months), dates, 'month')).toEqual({ first: '2014-03', last: '2020-11' })
  })

  it('ends on a journal entry that follows the last invoice', () => {
    expect(tenureColumns(row({ 2014: 100, 2020: 75, 2021: 30 }), dates, 'year').last).toBe('2021')
  })

  it('skips a column that shows blank because it nets to nothing', () => {
    expect(tenureColumns(row({ 2014: 100, 2020: 75, 2021: 0.2 }), dates, 'year').last).toBe('2020')
  })

  it('marks no end while more revenue is planned', () => {
    const planned = { ...dates, hasPlannedRevenue: true }
    expect(tenureColumns(row({ 2014: 100, 2020: 75 }), planned, 'year')).toEqual({ first: '2014', last: null })
  })

  it('marks neither side when the client was invoiced before and after the range', () => {
    expect(tenureColumns(row({ 2016: 10, 2018: 20 }), dates, 'year')).toEqual({ first: null, last: null })
  })

  it('marks nothing for a client never invoiced, such as a prospect with only an open deal', () => {
    expect(tenureColumns(row({ 2027: 500 }), undefined, 'year')).toEqual({ first: null, last: null })
  })
})
