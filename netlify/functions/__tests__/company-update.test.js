import { describe, expect, it } from 'vitest'

const { SETTING_VALIDATORS } = require('../company-update.js')

const { firstYear, headcountByYear, revenueCategoryOverrides } = SETTING_VALIDATORS

describe('firstYear', () => {
  it('accepts a past year, this year, or blank', () => {
    expect(() => firstYear(2009)).not.toThrow()
    expect(() => firstYear(new Date().getFullYear())).not.toThrow()
    expect(() => firstYear(null)).not.toThrow()
  })

  it.each([
    ['text', '2009'],
    ['a fraction', 2009.5],
    ['a two-digit year', 9],
    ['next year', new Date().getFullYear() + 1],
  ])('rejects %s', (_label, value) => {
    expect(() => firstYear(value)).toThrow(expect.objectContaining({ statusCode: 400 }))
  })
})

describe('headcountByYear', () => {
  it('accepts an empty object and decimal averages', () => {
    expect(() => headcountByYear({})).not.toThrow()
    expect(() => headcountByYear({ 2025: 18.5, 2026: 10000 })).not.toThrow()
  })

  it.each([
    ['an array', [12]],
    ['null', null],
    ['a two-digit year', { 26: 12 }],
    ['zero', { 2026: 0 }],
    ['a negative', { 2026: -3 }],
    ['more than 10,000', { 2026: 10001 }],
    ['text', { 2026: '12' }],
    ['infinity', { 2026: Infinity }],
  ])('rejects %s', (_label, value) => {
    expect(() => headcountByYear(value)).toThrow(expect.objectContaining({ statusCode: 400 }))
  })
})

describe('revenueCategoryOverrides', () => {
  it('accepts account ids mapped to one of the five types', () => {
    expect(() => revenueCategoryOverrides({})).not.toThrow()
    expect(() => revenueCategoryOverrides({ 357: 'project', 1150040009: 'recurring' })).not.toThrow()
  })

  it.each([
    ['an array', ['project']],
    ['an unknown type', { 357: 'services' }],
    ['a blank account id', { ' ': 'project' }],
  ])('rejects %s', (_label, value) => {
    expect(() => revenueCategoryOverrides(value)).toThrow(expect.objectContaining({ statusCode: 400 }))
  })
})
