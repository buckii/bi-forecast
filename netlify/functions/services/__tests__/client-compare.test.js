import { describe, expect, it } from 'vitest'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { compareClients } = require('../client-compare.js')

const row = (client, types) => ({
  client,
  types,
  total: Object.values(types).reduce((sum, amount) => sum + amount, 0),
})
const names = (rows) => rows.map((each) => each.client)

describe('compareClients', () => {
  const invoiced2026 = [
    row('Acme', { invoiced: 5000 }),
    row('Beta', { invoiced: 800 }),
    row('Gamma', { invoiced: 300 }),
  ]
  const plan2027 = [
    row('  acme ', { monthlyRecurring: 1200 }),
    row('Gamma', { weightedSales: 150 }),
    row('Delta', { wonUnscheduled: 900 }),
  ]

  it('lists clients from A missing in B, and clients only in B', () => {
    const { missingInB, onlyInB } = compareClients(invoiced2026, plan2027)
    expect(names(missingInB)).toEqual(['Beta'])
    expect(missingInB[0].b).toEqual({ total: 0, types: {} })
    expect(names(onlyInB)).toEqual(['Delta'])
  })

  it('matches names ignoring case and surrounding spaces', () => {
    const { inBoth } = compareClients(invoiced2026, plan2027)
    expect(inBoth[0]).toEqual({
      client: 'Acme',
      a: { total: 5000, types: { invoiced: 5000 } },
      b: { total: 1200, types: { monthlyRecurring: 1200 } },
    })
  })

  it('shows when a client is in B only through weighted sales', () => {
    const gamma = compareClients(invoiced2026, plan2027).inBoth.find((each) => each.client === 'Gamma')
    expect(gamma.b.types).toEqual({ weightedSales: 150 })
  })

  it('counts a client under the threshold in B as missing', () => {
    const { missingInB, inBoth } = compareClients(invoiced2026, plan2027, 200)
    expect(names(missingInB)).toEqual(['Beta', 'Gamma'])
    expect(names(inBoth)).toEqual(['Acme'])
  })
})
