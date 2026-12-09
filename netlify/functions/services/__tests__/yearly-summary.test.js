import { describe, expect, it } from 'vitest'
import { createRequire } from 'node:module'
import { summarizeYear as pageSummary } from '../../../../src/lib/yearly-revenue.js'

const require = createRequire(import.meta.url)
const { summarizeYear } = require('../yearly-summary.js')

const year = (number, clients, accounts) => ({
  year: number,
  total: accounts.reduce((sum, account) => sum + account.total, 0),
  quickBooksTotal: 0,
  accounts,
  clients: clients.map(([client, total]) => ({ client, total })),
  unattributed: { total: 0 },
})

// ACME was a client last year under another case; Beta brought in only 40 cents, so it counts as new.
const prior = year(
  2025,
  [
    ['ACME', 900],
    ['Beta', 0.4],
  ],
  [{ category: 'project', total: 900.4 }],
)
const current = year(
  2026,
  [
    ['Acme', 1000],
    ['Beta', 250],
    ['Gamma', 300.1],
  ],
  [
    { category: 'recurring', total: 1200 },
    { category: 'project', total: 400.1 },
    { category: 'discounts', total: -50 },
  ],
)

describe('server summary matches the Revenue by Year page', () => {
  it('classifies new and existing clients and totals each group and type the same way', () => {
    const server = summarizeYear(current, prior)
    const page = pageSummary(current, prior, null)

    expect(server.newClients).toEqual({ count: page.newClientCount, total: page.newRevenue })
    expect(server.existingClients).toEqual({ count: page.existingClientCount, total: page.existingRevenue })
    expect(server.unattributed).toBe(page.unattributedRevenue)
    expect(server.byType).toEqual(page.categories)
    expect(server.clients.map((client) => client.status)).toEqual(['existing', 'new', 'new'])
  })
})
