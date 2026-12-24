import { describe, expect, it } from 'vitest'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { buildPlan } = require('../revenue-plan.js')

const transaction = (client, amount) => ({ clientNormalized: client, amount })
const month = (key, transactions) => ({ month: key, transactions })

function plan({ months = [], priorMonths = [], clientPlans = [], entries = [], currentMonth = '2027-03' } = {}) {
  return buildPlan({ months, priorMonths, clientPlans, entries, currentMonth })
}

const rowFor = (rows, client) => rows.find((row) => row.client === client)

describe('buildPlan', () => {
  it('totals each client by component and month', () => {
    const rows = plan({
      months: [
        month('2027-01', { invoiced: [transaction('Acme', 1000)], weightedSales: [transaction('Acme', 250.555)] }),
        month('2027-02', { monthlyRecurring: [transaction('Acme', 500)] }),
      ],
    })

    expect(rowFor(rows, 'Acme')).toMatchObject({
      months: { '2027-01': { invoiced: 1000, weightedSales: 250.56 }, '2027-02': { monthlyRecurring: 500 } },
      types: { invoiced: 1000, weightedSales: 250.56, monthlyRecurring: 500 },
      identified: 1750.56,
      unidentified: 0,
      total: 1750.56,
    })
  })

  it('counts only invoices and journal entries in months before this one as actual', () => {
    const rows = plan({
      currentMonth: '2027-02',
      months: [
        month('2027-01', { invoiced: [transaction('Acme', 1000)], delayedCharges: [transaction('Acme', 300)] }),
        month('2027-02', { invoiced: [transaction('Acme', 700)] }),
      ],
    })

    expect(rowFor(rows, 'Acme').actualToDate).toBe(1000)
  })

  it('puts dated unidentified revenue in its month and undated in the year total only', () => {
    const rows = plan({
      entries: [
        { client: 'Acme', amount: 2000, month: '2027-06' },
        { client: 'Acme', amount: 5000, month: null },
      ],
    })

    expect(rowFor(rows, 'Acme')).toMatchObject({
      months: { '2027-06': { unidentified: 2000 } },
      undated: 5000,
      unidentified: 7000,
      identified: 0,
      total: 7000,
    })
  })

  it('leaves new business without a client off the client rows', () => {
    expect(plan({ entries: [{ client: null, pod: 'Product', product: 'Kiosk', amount: 9000, month: null }] })).toEqual(
      [],
    )
  })

  it('adds the prior year and the saved owner, pod and notes', () => {
    const rows = plan({
      priorMonths: [month('2026-05', { invoiced: [transaction('Acme', 4000)] })],
      clientPlans: [{ client: 'Acme', ownerId: 'u1', projectLeadId: 'u2', pod: 'Support', notes: 'Renewal in May' }],
    })

    expect(rowFor(rows, 'Acme')).toMatchObject({
      priorYear: 4000,
      total: 0,
      ownerId: 'u1',
      projectLeadId: 'u2',
      pod: 'Support',
      notes: 'Renewal in May',
      lookForGrants: false,
    })
  })

  it('keeps a client with a saved plan even when it has no revenue', () => {
    expect(rowFor(plan({ clientPlans: [{ client: 'Quiet Co', notes: '' }] }), 'Quiet Co')).toBeDefined()
  })

  it('drops a client whose amounts net to zero in both years', () => {
    const rows = plan({
      months: [month('2027-04', { journalEntries: [transaction('Shift Co', 500), transaction('Shift Co', -500)] })],
    })
    expect(rowFor(rows, 'Shift Co')).toBeUndefined()
  })
})
