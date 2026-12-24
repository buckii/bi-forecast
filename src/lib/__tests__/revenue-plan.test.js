import { describe, expect, it } from 'vitest'
import { canEditEntry, compareClients, newBusinessByPod, planStatus, planTotals } from '../revenue-plan.js'

const row = (client, fields) => ({
  client,
  priorYear: 0,
  identified: 0,
  unidentified: 0,
  total: 0,
  actualToDate: 0,
  ...fields,
})

describe('planTotals', () => {
  it('adds new business with no client to the unidentified total', () => {
    const clients = [row('Acme', { identified: 1000, unidentified: 200, total: 1200, priorYear: 900 })]
    const entries = [
      { client: 'Acme', amount: 200 },
      { client: null, pod: 'Product', amount: 5000 },
    ]

    expect(planTotals(clients, entries)).toMatchObject({
      identified: 1000,
      unidentified: 5200,
      newBusiness: 5000,
      total: 6200,
      priorYear: 900,
    })
  })
})

describe('planStatus', () => {
  it.each([
    [95, 100, 'onTrack'],
    [120, 100, 'onTrack'],
    [90, 100, 'watch'],
    [75, 100, 'behind'],
    [50, 0, 'new'],
    [0, 0, null],
  ])('a plan of %s against %s is %s', (current, planned, status) => {
    expect(planStatus(current, planned)).toBe(status)
  })
})

describe('compareClients', () => {
  const snapshot = [
    row('Acme', {
      total: 1000,
      months: { '2027-01': { invoiced: 300 }, '2027-02': { unidentified: 200 }, '2027-05': { weightedSales: 500 } },
    }),
    row('Gone Co', { total: 400, months: {} }),
  ]

  it('compares each client and counts the snapshot’s months before this one as planned to date', () => {
    const comparison = compareClients([row('Acme', { total: 700 })], snapshot, '2027-03')

    expect(comparison.get('Acme')).toEqual({ snapshotTotal: 1000, change: -300, plannedToDate: 500, status: 'behind' })
  })

  it('keeps a client the working plan dropped, and marks one the snapshot did not have as new', () => {
    const comparison = compareClients([row('Fresh Co', { total: 800 })], snapshot, '2027-03')

    expect(comparison.get('Gone Co')).toMatchObject({ change: -400, status: 'behind' })
    expect(comparison.get('Fresh Co')).toMatchObject({ snapshotTotal: 0, change: 800, status: 'new' })
  })
})

describe('newBusinessByPod', () => {
  it('groups by pod, then by product, with unsplit estimates first', () => {
    const entries = [
      { id: '1', client: null, pod: 'Product', product: 'Kiosk', amount: 3000 },
      { id: '2', client: null, pod: 'Product', product: null, amount: 1000 },
      { id: '3', client: null, pod: 'Product', product: 'App', amount: 2000 },
      { id: '4', client: 'Acme', pod: null, amount: 9999 },
    ]

    const [product] = newBusinessByPod(entries, ['Creative', 'Product'])
    expect(product.pod).toBe('Product')
    expect(product.total).toBe(6000)
    expect(product.products.map((group) => [group.product, group.total])).toEqual([
      [null, 1000],
      ['App', 2000],
      ['Kiosk', 3000],
    ])
  })
})

describe('canEditEntry', () => {
  const viewer = { id: 'u1', role: 'viewer' }

  it('allows the estimate’s owner or the client’s owner, and no one else', () => {
    expect(canEditEntry(viewer, { client: null, ownerId: 'u1' }, null)).toBe(true)
    expect(canEditEntry(viewer, { client: 'Acme', ownerId: 'u2' }, { ownerId: 'u1' })).toBe(true)
    expect(canEditEntry(viewer, { client: 'Acme', ownerId: 'u2' }, { ownerId: 'u3' })).toBe(false)
  })
})
