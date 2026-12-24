import { describe, expect, it } from 'vitest'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { entryFields, planGoalFields } = require('../plan-input.js')

const userIds = new Set(['u1'])
const badRequest = expect.objectContaining({ statusCode: 400 })
const entry = (fields) => entryFields(fields, { userIds, year: 2027 })

describe('entryFields', () => {
  it('keeps a client estimate free of pod and product', () => {
    expect(entry({ client: ' Acme ', pod: 'Product', product: 'Kiosk', amount: 1200.555, month: '2027-04' })).toEqual({
      client: 'Acme',
      pod: null,
      product: null,
      amount: 1200.56,
      month: '2027-04',
      description: '',
      ownerId: null,
    })
  })

  it('takes a pod and product for new business, with no month', () => {
    expect(entry({ pod: 'Product', product: 'Kiosk', amount: 5000, ownerId: 'u1' })).toMatchObject({
      client: null,
      pod: 'Product',
      product: 'Kiosk',
      month: null,
      ownerId: 'u1',
    })
  })

  it.each([
    ['new business with no pod', { amount: 100 }],
    ['an unknown pod', { pod: 'Sales', amount: 100 }],
    ['a zero amount', { client: 'Acme', amount: 0 }],
    ['an amount sent as text', { client: 'Acme', amount: '100' }],
    ['a month in another year', { client: 'Acme', amount: 100, month: '2028-01' }],
    ['an owner from outside the company', { client: 'Acme', amount: 100, ownerId: 'u9' }],
  ])('rejects %s', (_label, fields) => {
    expect(() => entry(fields)).toThrow(badRequest)
  })
})

describe('planGoalFields', () => {
  it('accepts blank goals', () => {
    expect(planGoalFields({})).toEqual({ revenue: null, netMargin: null })
  })

  it.each([
    ['a negative revenue goal', { revenue: -1 }],
    ['a margin over 100', { netMargin: 120 }],
  ])('rejects %s', (_label, fields) => {
    expect(() => planGoalFields(fields)).toThrow(badRequest)
  })
})
