import { describe, expect, it } from 'vitest'
import { createRequire } from 'node:module'
import { monthlyClientRows as pageRows } from '../../../../src/lib/client-totals.js'
import { monthsBetween as pageMonthsBetween } from '../../../../src/lib/month-keys.js'
import { TRANSACTION_TYPES } from '../../../../src/lib/transaction-types.js'
import { MONTH_KEYS, TRANSACTIONS_BY_MONTH } from './fixtures/client-months.js'

const require = createRequire(import.meta.url)
const {
  COMPONENT_TYPES,
  enabledTypesFor,
  loadWithinBudget,
  monthlyClientRows,
  roundRow,
} = require('../client-revenue.js')
const { monthsBetween } = require('../../utils/month-keys.js')

const cents = (rows) =>
  rows
    .map(({ client, months, total }) => ({
      client,
      total: Math.round(total * 100),
      months: Object.fromEntries(Object.entries(months).map(([key, amount]) => [key, Math.round(amount * 100)])),
    }))
    .sort((left, right) => left.client.localeCompare(right.client))

describe('server grouping matches the Revenue by Client page', () => {
  it('maps each component to the type the page filters on', () => {
    expect(COMPONENT_TYPES).toEqual(Object.fromEntries(TRANSACTION_TYPES.map((type) => [type.component, type.value])))
  })

  it.each([
    ['all six components', Object.keys(COMPONENT_TYPES)],
    ['invoiced only', ['invoiced']],
    ['Pipedrive only', ['wonUnscheduled', 'weightedSales']],
  ])('gives the same rows for %s', (_label, components) => {
    const enabled = enabledTypesFor(components)
    const server = monthlyClientRows(TRANSACTIONS_BY_MONTH, MONTH_KEYS, enabled)
    expect(cents(server)).toEqual(cents(pageRows(TRANSACTIONS_BY_MONTH, MONTH_KEYS, enabled)))
  })

  it('walks month keys the same way, across a year end', () => {
    expect(monthsBetween('2026-11', '2027-02')).toEqual(pageMonthsBetween('2026-11', '2027-02'))
  })
})

describe('roundRow', () => {
  it('rounds to cents, drops zero components and leaves out months under half a dollar', () => {
    const row = {
      client: 'X',
      total: 100.304,
      types: { invoiced: 100.004, journalEntries: 0.3, delayedCharges: 0.001 },
      months: { '2026-01': 0.3, '2026-02': 100.004 },
    }
    expect(roundRow(row)).toEqual({
      client: 'X',
      total: 100.3,
      types: { invoiced: 100, journalEntries: 0.3 },
      months: { '2026-02': 100 },
    })
  })
})

describe('loadWithinBudget', () => {
  it('stops starting months once the budget is spent and reports the rest', async () => {
    let clock = 0
    const load = async (monthKey) => {
      clock += 1000
      return monthKey
    }
    const { loaded, remaining } = await loadWithinBudget(['a', 'b', 'c', 'd', 'e'], load, {
      now: () => clock,
      budgetMs: 2500,
    })
    expect(Object.keys(loaded).sort()).toEqual(['a', 'b', 'c'])
    expect(remaining).toEqual(['d', 'e'])
  })
})
