import { describe, expect, it } from 'vitest'
import {
  classifyClients,
  growthPercent,
  mergeHeadcounts,
  nextCategoryOverrides,
  summarizeYear,
} from '../yearly-revenue.js'

const categories = (values = {}) => ({ recurring: 0, project: 0, product: 0, other: 0, discounts: 0, ...values })
const client = (name, total, values = { project: total }) => ({ client: name, total, categories: categories(values) })

const priorYear = {
  year: 2025,
  total: 1000,
  clients: [client('Acme', 900), client('Zeroed Out', 0)],
  unattributed: { total: 100, categories: categories({ other: 100 }) },
  accounts: [],
}

const year = {
  year: 2026,
  total: 1250.4,
  clients: [client('ACME', 700, { recurring: 600, project: 100 }), client('Zeroed Out', 300), client('Brand New', 200)],
  unattributed: { total: 50, categories: categories({ discounts: -50, other: 100 }) },
  accounts: [
    { id: '1', category: 'recurring', total: 600 },
    { id: '2', category: 'project', total: 600.4 },
    { id: '3', category: 'other', total: 100 },
    { id: '4', category: 'discounts', total: -50 },
  ],
}

describe('classifyClients', () => {
  const statuses = Object.fromEntries(classifyClients(year, priorYear).map((entry) => [entry.client, entry.status]))

  it('calls a client existing when it had revenue last year, ignoring case', () => {
    expect(statuses.ACME).toBe('existing')
  })

  it('calls a client new when last year it was absent or at $0', () => {
    expect(statuses['Brand New']).toBe('new')
    expect(statuses['Zeroed Out']).toBe('new')
  })

  it('returns null until the prior year has loaded', () => {
    expect(classifyClients(year, null)).toBeNull()
  })
})

describe('summarizeYear', () => {
  const summary = summarizeYear(year, priorYear, 5)

  it('splits the total into new, existing and unattributed, which add back up to it', () => {
    expect(summary).toMatchObject({ newRevenue: 500, existingRevenue: 700, newClientCount: 2, existingClientCount: 1 })
    expect(summary.newRevenue + summary.existingRevenue + summary.unattributedRevenue).toBeCloseTo(summary.total, 2)
  })

  it('totals each type from the accounts, and the types add up to the total', () => {
    expect(summary.categories).toEqual({ recurring: 600, project: 600.4, product: 0, other: 100, discounts: -50 })
    const categorySum = Object.values(summary.categories).reduce((sum, amount) => sum + amount, 0)
    expect(categorySum).toBeCloseTo(summary.total, 2)
  })

  it('divides revenue by headcount', () => {
    expect(summary.revenuePerEmployee).toBeCloseTo(250.08, 2)
  })

  it('has no revenue per employee without a headcount', () => {
    expect(summarizeYear(year, priorYear, null)).toMatchObject({ headcount: null, revenuePerEmployee: null })
    expect(summarizeYear(year, priorYear, 0).revenuePerEmployee).toBeNull()
  })

  it('leaves new and existing empty while the prior year is loading', () => {
    expect(summarizeYear(year, null, 5)).toMatchObject({
      newRevenue: null,
      existingRevenue: null,
      newClientCount: null,
      unattributedRevenue: 50,
    })
  })
})

describe('growthPercent', () => {
  it('compares against the prior total, and has nothing to say without one', () => {
    expect(growthPercent(1250, 1000)).toBe(25)
    expect(growthPercent(500, 1000)).toBe(-50)
    expect(growthPercent(500, 0)).toBeNull()
    expect(growthPercent(500, undefined)).toBeNull()
  })
})

describe('nextCategoryOverrides', () => {
  const account = { id: '357', defaultCategory: 'other' }

  it('stores a choice that differs from the default', () => {
    expect(nextCategoryOverrides({ 1: 'product' }, account, 'project')).toEqual({ 1: 'product', 357: 'project' })
  })

  it('removes the override when the default is picked again', () => {
    expect(nextCategoryOverrides({ 357: 'project' }, account, 'other')).toEqual({})
  })
})

describe('mergeHeadcounts', () => {
  it('lays the inputs over the stored years, keeps the rest, and drops an emptied year', () => {
    expect(mergeHeadcounts({ 2019: 12, 2025: 20, 2026: 21 }, { 2025: '22.5', 2026: '' })).toEqual({
      2019: 12,
      2025: 22.5,
    })
  })
})
