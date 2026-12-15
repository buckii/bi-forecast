import { describe, expect, it } from 'vitest'
import { buildYearlyRevenue, defaultCategory, validateYear } from '../yearly-revenue.js'

const column = (title, key) => ({ ColTitle: title, ColType: 'Money', MetaData: [{ Name: 'ColKey', Value: key }] })

// Acme, then City (a parent with its own postings, one sub-customer, and its Total column), then
// ACME Inc, which the alias below folds into Acme, then the no-customer column and the row total.
const columns = [
  { ColTitle: '', ColType: 'Account', MetaData: [{ Name: 'ColKey', Value: 'account' }] },
  column('Acme', '1'),
  column('City', '2'),
  column('City Parks', '3'),
  column('Total City', '2'),
  column('ACME Inc', '4'),
  column('Not Specified', 'not_specified'),
  column('TOTAL', 'total'),
]

const cells = (name, id, amounts) => [{ value: name, id }, ...amounts.map((value) => ({ value }))]
const dataRow = (name, id, amounts) => ({ type: 'Data', ColData: cells(name, id, amounts) })

//                            Acme    City   Parks  TotCity  ACMEInc  N/S     TOTAL
const incomeRows = [
  dataRow('Discounts given', '184', ['-10.00', '', '', '', '', '', '-10.00']),
  {
    type: 'Section',
    Header: { ColData: cells('Project Income', '110', ['100.00', '50.00', '', '50.00', '', '', '150.00']) },
    Rows: { Row: [dataRow('Project Income - Points', '342', ['', '', '200.00', '200.00', '', '', '200.00'])] },
    Summary: {
      ColData: cells('Total Project Income', undefined, ['100.00', '50.00', '200.00', '250.00', '', '', '350.00']),
    },
  },
  {
    type: 'Section',
    Header: { ColData: cells('Recurring Income', '338', ['', '', '', '', '', '', '']) },
    Rows: {
      Row: [
        dataRow('Recurring Income - Monthly', '339', ['300.00', '', '', '', '40.00', '', '340.00']),
        dataRow('Recurring Income - Product', '900', ['', '', '', '', '', '25.00', '25.00']),
      ],
    },
    Summary: {
      ColData: cells('Total Recurring Income', undefined, ['300.00', '', '', '', '40.00', '25.00', '365.00']),
    },
  },
  dataRow('Support Income (Non-recurring)', '500', ['', '', '', '', '0.20', '', '0.20']),
  dataRow('Commission Revenue', '357', ['', '', '', '', '', '5.00', '5.00']),
]

const report = {
  Header: { ReportBasis: 'Accrual', Option: [{ Name: 'NoReportData', Value: 'false' }] },
  Columns: { Column: columns },
  Rows: {
    Row: [
      {
        type: 'Section',
        group: 'Income',
        Header: { ColData: [{ value: 'Income' }] },
        Rows: { Row: incomeRows },
        Summary: { ColData: cells('Total Income', undefined, ['', '', '', '', '', '', '710.20']) },
      },
      {
        type: 'Section',
        group: 'OtherIncome',
        Rows: { Row: [dataRow('Interest', '9', ['', '', '', '', '', '99.00', '99.00'])] },
      },
    ],
  },
}

const aliases = { 'acme inc': 'Acme' }
const resolveClientName = (name) => aliases[name.toLowerCase()] || name

describe('buildYearlyRevenue', () => {
  const result = buildYearlyRevenue(report, { resolveClientName, overrides: { 357: 'project' } })
  const byClient = Object.fromEntries(result.clients.map((client) => [client.client, client]))
  const byAccount = Object.fromEntries(result.accounts.map((account) => [account.id, account]))

  it('ties the income accounts out to the QuickBooks Income total, leaving out Other Income', () => {
    expect(result.total).toBe(710.2)
    expect(result.quickBooksTotal).toBe(710.2)
  })

  it("names accounts by full path and keeps a parent account's own postings", () => {
    expect(byAccount['110']).toMatchObject({ name: 'Project Income', total: 150 })
    expect(byAccount['342'].name).toBe('Project Income:Project Income - Points')
    expect(byAccount['338']).toBeUndefined()
  })

  it('rolls a sub-customer into its parent through the Total column', () => {
    expect(byClient.City.total).toBe(250)
    expect(byClient['City Parks']).toBeUndefined()
  })

  it('merges two customers that resolve to one client', () => {
    expect(byClient.Acme.categories).toMatchObject({ project: 100.2, recurring: 340, discounts: -10 })
    expect(byClient['ACME Inc']).toBeUndefined()
  })

  it('keeps revenue with no customer as unattributed', () => {
    expect(result.unattributed).toEqual({
      total: 30,
      categories: { recurring: 0, project: 5, product: 25, other: 0, discounts: 0 },
    })
  })

  it('lets an override beat the default category, and reports both', () => {
    expect(byAccount['357']).toMatchObject({ category: 'project', defaultCategory: 'other' })
  })

  it('adds clients and unattributed back up to the total', () => {
    const clientSum = result.clients.reduce((sum, client) => sum + client.total, 0) + result.unattributed.total
    expect(clientSum).toBeCloseTo(result.total, 2)
  })

  it('drops a client whose every category is under half a dollar', () => {
    const lone = buildYearlyRevenue(report, { overrides: {} })
    expect(lone.clients.find((client) => client.client === 'ACME Inc')).toMatchObject({ total: 40.2 })

    const tiny = { ...report, Columns: { Column: columns } }
    tiny.Rows = { Row: [{ ...report.Rows.Row[0], Rows: { Row: [incomeRows[3]] } }] }
    expect(buildYearlyRevenue(tiny).clients).toEqual([])
  })

  it('returns zeros for a year with no income', () => {
    const empty = {
      Header: { Option: [{ Name: 'NoReportData', Value: 'true' }] },
      Columns: { Column: columns },
      Rows: {},
    }
    expect(buildYearlyRevenue(empty)).toMatchObject({ total: 0, quickBooksTotal: 0, accounts: [], clients: [] })
  })

  it('throws on a report with no columns, or rows without an Income section', () => {
    expect(() => buildYearlyRevenue({})).toThrow(/no columns/)
    expect(() => buildYearlyRevenue({ Columns: { Column: columns }, Rows: { Row: [report.Rows.Row[1]] } })).toThrow(
      /no Income section/,
    )
  })
})

describe('defaultCategory', () => {
  it.each([
    ['Channel discount:Stripe discount', 'discounts'],
    ['Recurring Income:Recurring Income - Product', 'product'],
    ['Recurring Income:Recurring Income - Monthly:Software License Revenue - Monthly', 'product'],
    ['Stripe Sales', 'product'],
    ['Recurring Income:Recurring Income - Monthly:Recurring Income - Monthly Support', 'recurring'],
    ['Support Income (Non-recurring)', 'project'],
    ['Project Income:Project Income - Points', 'project'],
    ['Hourly Billing', 'project'],
    ['Subcontracted Services', 'project'],
    ['Workshop Fees', 'project'],
    ['Commission Revenue', 'other'],
  ])('%s is %s', (path, category) => {
    expect(defaultCategory(path)).toBe(category)
  })
})

describe('validateYear', () => {
  it('accepts a four-digit year from 2000 through the last year allowed', () => {
    expect(validateYear('2000', 2026)).toBeNull()
    expect(validateYear('2026', 2026)).toBeNull()
  })

  it('reaches three years ahead by default', () => {
    const thisYear = new Date().getUTCFullYear()
    expect(validateYear(String(thisYear + 3))).toBeNull()
    expect(validateYear(String(thisYear + 4))).toMatch(/between/)
  })

  it('rejects other shapes and years out of range', () => {
    expect(validateYear('26', 2026)).toMatch(/YYYY/)
    expect(validateYear(undefined, 2026)).toMatch(/YYYY/)
    expect(validateYear('1999', 2026)).toMatch(/between/)
    expect(validateYear('2027', 2026)).toMatch(/between/)
  })
})
