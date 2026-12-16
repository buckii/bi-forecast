import { describe, expect, it, vi } from 'vitest'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { firstBilledMonths, splitNewRevenue } = require('../new-clients.js')

const sale = (name, date, amount = 100) => ({ TxnDate: date, TotalAmt: amount, CustomerRef: { name } })
const split = async (start, { total = 1000, through = 600, year = 2026 } = {}) => {
  const load = vi.fn(async () => [{ client: 'ACME', total: through }])
  const [client] = await splitNewRevenue([{ client: 'Acme', total }], year, new Map(start && [['acme', start]]), load)
  return { newRevenue: client.newRevenue, status: client.status, months: load.mock.calls.map(([month]) => month) }
}

describe('firstBilledMonths', () => {
  it('takes the earliest paid sale, with sub-customers and other names under the one client', () => {
    const resolve = (name) => (name === 'Acme Inc' ? 'Acme' : name)
    const sales = [
      sale('Acme', '2025-12-05'),
      sale('Acme Inc:Website', '2025-10-21'),
      sale('ACME', '2025-11-01'),
      sale('Acme', '2024-01-01', 0),
    ]
    expect(firstBilledMonths(sales, resolve)).toEqual(new Map([['acme', '2025-10']]))
  })
})

describe('splitNewRevenue', () => {
  it('counts revenue through September as new for a client who started the October before', async () => {
    expect(await split('2025-10')).toEqual({ newRevenue: 600, status: 'new', months: ['2026-09'] })
  })

  it('counts a client as new with six new months in the year, and existing with five', async () => {
    expect(await split('2025-07')).toMatchObject({ status: 'new', months: ['2026-06'] })
    expect(await split('2025-06')).toMatchObject({ status: 'existing', newRevenue: 600, months: ['2026-05'] })
  })

  it('needs no extra report when the whole year is new or the whole year is existing', async () => {
    expect(await split('2026-11')).toEqual({ newRevenue: 1000, status: 'new', months: [] })
    expect(await split('2026-01')).toEqual({ newRevenue: 1000, status: 'new', months: [] })
    expect(await split('2025-01')).toEqual({ newRevenue: 0, status: 'existing', months: [] })
  })

  it('keeps a client who returns after years away as existing', async () => {
    expect(await split('2015-03')).toEqual({ newRevenue: 0, status: 'existing', months: [] })
  })

  it('counts a client never billed as new', async () => {
    expect(await split(null)).toEqual({ newRevenue: 1000, status: 'new', months: [] })
  })

  it('counts nothing as new when all the revenue came after the first 12 months', async () => {
    const clients = await splitNewRevenue(
      [{ client: 'Acme', total: 500 }],
      2026,
      new Map([['acme', '2025-10']]),
      async () => [],
    )
    expect(clients[0].newRevenue).toBe(0)
  })

  it('asks for one report for clients whose first 12 months end together', async () => {
    const load = vi.fn(async () => [])
    const starts = new Map([
      ['a', '2025-10'],
      ['b', '2025-10'],
    ])
    await splitNewRevenue(
      [
        { client: 'A', total: 1 },
        { client: 'B', total: 1 },
      ],
      2026,
      starts,
      load,
    )
    expect(load).toHaveBeenCalledTimes(1)
  })
})
