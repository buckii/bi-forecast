import { describe, expect, it } from 'vitest'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { clientInvoiceDates, clientsWithPlans, parseTransactionListReport } = require('../client-invoice-dates.js')

const invoice = (TxnDate, name, TotalAmt = 100) => ({ TxnDate, TotalAmt, CustomerRef: { name } })

describe('clientInvoiceDates', () => {
  it('spans every spelling and sub-customer that lands on the client’s row', () => {
    const resolve = (name) => (name === 'ACME Corp.' ? 'Acme' : name)
    const invoices = [
      invoice('2020-05-01', 'Acme'),
      invoice('2012-01-09', 'ACME Corp.'),
      invoice('2023-02-01', 'Parent:Acme'),
    ]

    expect(clientInvoiceDates(invoices, resolve)).toEqual({ Acme: { first: '2012-01-09', last: '2023-02-01' } })
  })

  it('ignores voided and zero invoices', () => {
    const invoices = [invoice('2020-05-01', 'Acme'), invoice('2024-05-01', 'Acme', 0)]
    expect(clientInvoiceDates(invoices, (name) => name).Acme.last).toBe('2020-05-01')
  })
})

describe('clientsWithPlans', () => {
  const revenue = (clientNormalized, amount = 100) => ({ clientNormalized, amount })
  const plans = (months, openDeals = []) => [...clientsWithPlans(months, openDeals, '2026-12', (name) => name)]

  it('counts every type after the current month, but not a reversal on its own', () => {
    const transactions = {
      journalEntries: [revenue('Shifted'), revenue('Reversed', -200)],
      monthlyRecurring: [revenue('Recurring')],
    }
    expect(plans([{ month: '2027-01', transactions }])).toEqual(['Shifted', 'Recurring'])
  })

  it('does not count what was already invoiced this month, only what is still unbilled', () => {
    const transactions = { invoiced: [revenue('Billed')], delayedCharges: [revenue('Unbilled')] }
    expect(plans([{ month: '2026-12', transactions }])).toEqual(['Unbilled'])
  })

  it('ignores past months', () => {
    expect(plans([{ month: '2026-11', transactions: { delayedCharges: [revenue('Past')] } }])).toEqual([])
  })

  it('counts any open deal, even one with no odds or an old date', () => {
    expect(plans([], [{ orgName: 'Deal Co', probability: 0, expectedCloseDate: '2020-01-01' }])).toEqual(['Deal Co'])
  })
})

describe('parseTransactionListReport', () => {
  const columns = { Column: [{}, {}, {}] }
  const row = (...values) => ({ type: 'Data', ColData: values.map((value) => ({ value })) })

  it('reads rows, nested sections included', () => {
    const report = {
      Columns: columns,
      Rows: {
        Row: [
          row('2020-05-01', 'Acme', '1500.00'),
          { type: 'Section', Rows: { Row: [row('2021-01-01', 'Beta', '5')] } },
        ],
      },
    }
    expect(parseTransactionListReport(report)).toEqual([
      invoice('2020-05-01', 'Acme', 1500),
      invoice('2021-01-01', 'Beta', 5),
    ])
  })

  it('throws on anything that is not the report, rather than reading it as no invoices', () => {
    expect(() => parseTransactionListReport({})).toThrow('Unexpected')
  })
})
