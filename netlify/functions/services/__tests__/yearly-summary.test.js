import { describe, expect, it } from 'vitest'
import { createRequire } from 'node:module'
import { summarizeYear as pageSummary } from '../../../../src/lib/yearly-revenue.js'

const require = createRequire(import.meta.url)
const { summarizeYear } = require('../yearly-summary.js')

const current = {
  year: 2026,
  total: 1550.1,
  quickBooksTotal: 1550.1,
  accounts: [
    { category: 'recurring', total: 1200 },
    { category: 'project', total: 400.1 },
    { category: 'discounts', total: -50 },
  ],
  clients: [
    { client: 'Acme', total: 1000, newRevenue: 0, status: 'existing' },
    { client: 'Halfway', total: 250, newRevenue: 150.5, status: 'new' },
    { client: 'Gamma', total: 300.1, newRevenue: 300.1, status: 'new' },
  ],
  unattributed: { total: 0 },
}

describe('server summary matches the Revenue by Year page', () => {
  it('totals new and existing revenue, client counts and each type the same way', () => {
    const server = summarizeYear(current)
    const page = pageSummary(current, null)

    expect(server.newClients).toEqual({ count: page.newClientCount, total: page.newRevenue })
    expect(server.existingClients).toEqual({ count: page.existingClientCount, total: page.existingRevenue })
    expect(server.unattributed).toBe(page.unattributedRevenue)
    expect(server.byType).toEqual(page.categories)
    expect(server.newClients).toEqual({ count: 2, total: 450.6 })
  })
})
