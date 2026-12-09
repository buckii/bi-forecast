import { describe, expect, it } from 'vitest'
import { customerName } from '../qb-records.js'

describe('customerName', () => {
  it('names a sub-customer the way its invoices do', () => {
    const charge = { CustomerRef: { name: 'City of Hilliard:City of Hilliard Rec Center Website' } }
    expect(customerName(charge)).toBe('City of Hilliard Rec Center Website')
  })

  it('keeps a plain customer name', () => {
    expect(customerName({ CustomerRef: { name: 'True Citrus' } })).toBe('True Citrus')
  })

  it('falls back when there is no customer', () => {
    expect(customerName({})).toBe('Unknown Customer')
  })
})
