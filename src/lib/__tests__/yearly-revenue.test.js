import { describe, expect, it } from 'vitest'
import { growthPercent, mergeHeadcounts, nextCategoryOverrides, summarizeYear } from '../yearly-revenue.js'

const categories = (values = {}) => ({ recurring: 0, project: 0, product: 0, other: 0, discounts: 0, ...values })
const client = (name, total, newRevenue, status) => ({ client: name, total, newRevenue, status })

const year = {
  year: 2026,
  total: 1250.4,
  clients: [
    client('Acme', 700, 0, 'existing'),
    client('Halfway', 300, 200, 'existing'),
    client('Beta', 200, 200, 'new'),
  ],
  unattributed: { total: 50, categories: categories({ discounts: -50, other: 100 }) },
  accounts: [
    { id: '1', category: 'recurring', total: 600 },
    { id: '2', category: 'project', total: 600.4 },
    { id: '3', category: 'other', total: 100 },
    { id: '4', category: 'discounts', total: -50 },
  ],
}

describe('summarizeYear', () => {
  const summary = summarizeYear(year, 5)

  it('puts each part of a split client in its own group but counts the client once', () => {
    expect(summary).toMatchObject({ newRevenue: 400, existingRevenue: 800, newClientCount: 1, existingClientCount: 2 })
  })

  it('splits the total into new, existing and unattributed, which add back up to it', () => {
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
    expect(summarizeYear(year, null)).toMatchObject({ headcount: null, revenuePerEmployee: null })
    expect(summarizeYear(year, 0).revenuePerEmployee).toBeNull()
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
