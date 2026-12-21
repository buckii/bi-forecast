import { describe, expect, it } from 'vitest'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { parseScenario, scenarioProbability } = require('../deal-scenarios.js')
const { monthsUnderScenario, weightedSalesShare } = require('../revenue-components.js')
const { applyScenario } = require('../transaction-components/pipedrive.js')
const PipedriveService = require('../pipedrive.js')

const DOUBLE = { type: 'multiply', factor: 2 }
const AT_LEAST_20 = { type: 'threshold', min: 20 }
const ACTUAL = { type: 'actual' }

describe('scenarioProbability', () => {
  it('multiplies, and caps at 100', () => {
    expect(scenarioProbability(20, DOUBLE)).toBe(40)
    expect(scenarioProbability(60, DOUBLE)).toBe(100)
  })

  it('counts a deal at exactly the minimum as 100, and leaves one just under it alone', () => {
    expect(scenarioProbability(20, AT_LEAST_20)).toBe(100)
    expect(scenarioProbability(19, AT_LEAST_20)).toBe(19)
  })

  it('keeps a 0% deal and a deal with no probability at zero', () => {
    for (const scenario of [ACTUAL, DOUBLE, AT_LEAST_20]) {
      expect(scenarioProbability(0, scenario)).toBe(0)
      expect(scenarioProbability(undefined, scenario)).toBe(0)
    }
  })
})

describe('parseScenario', () => {
  it('defaults to actual, a factor of 2 and a minimum of 20', () => {
    expect(parseScenario({})).toEqual(ACTUAL)
    expect(parseScenario({ scenario: 'multiply' })).toEqual(DOUBLE)
    expect(parseScenario({ scenario: 'threshold' })).toEqual(AT_LEAST_20)
  })

  it('reads numbers from a query string', () => {
    expect(parseScenario({ scenario: 'multiply', scenario_factor: '1.5' })).toEqual({ type: 'multiply', factor: 1.5 })
  })

  it.each([
    [{ scenario: 'triple' }, /scenario must be one of/],
    [{ scenario: 'multiply', scenario_factor: 11 }, /scenario_factor must be a number from 1 to 10/],
    [{ scenario: 'threshold', scenario_min: -1 }, /scenario_min must be a number from 0 to 100/],
    [{ scenario: 'threshold', scenario_min: 'abc' }, /scenario_min must be a number/],
  ])('rejects %j', (args, message) => {
    expect(() => parseScenario(args)).toThrow(message)
  })
})

describe("one deal's spread under each scenario", () => {
  // Pipedrive's own weighted value disagrees with value × probability, so actual must use it and scenarios must not.
  const deal = { value: 9000, probability: 20, weightedValue: 1500, duration: 3, expectedCloseDate: '2027-01-15' }
  const months = ['2027-01', '2027-02', '2027-03']
  const spreadTotal = (scenario) =>
    months.reduce((total, month) => total + weightedSalesShare(deal, month, scenario), 0)

  it.each([
    ['actual', ACTUAL, 1500],
    ['×2', DOUBLE, 3600],
    ['≥20% as 100%', AT_LEAST_20, 9000],
  ])('%s adds back up to the whole weighted value', (_label, scenario, total) => {
    expect(spreadTotal(scenario)).toBeCloseTo(total, 2)
  })
})

describe('applyScenario on cached weighted sales', () => {
  const cached = {
    id: 'ws-2002',
    type: 'weightedSales',
    docNumber: 2002,
    amount: 23356.67,
    clientRaw: 'Geben Communication',
    clientNormalized: 'Geben Communication',
    description: 'IBP Website',
    details: {
      month: '2027-01',
      totalValue: 143000,
      probability: 49,
      probabilitySource: 'stage',
      expectedCloseDate: '2027-01-29',
      duration: 3,
    },
  }

  it('recomputes the amount and says how the probability was reached', () => {
    const [doubled] = applyScenario([cached], DOUBLE)
    expect(doubled.amount).toBeCloseTo((143000 * 0.98) / 3, 1)
    expect(doubled.details.probabilityDisplay).toBe('98% (scenario: ×2 of 49%, stage default)')
  })

  it('leaves actual numbers untouched', () => {
    expect(applyScenario([cached], ACTUAL)).toEqual([cached])
  })
})

describe('monthsUnderScenario', () => {
  it('replaces only weighted sales', () => {
    const months = [{ month: '2027-01-01', components: { invoiced: 500, weightedSales: 10 } }]
    const deals = [{ value: 1000, probability: 30, expectedCloseDate: '2027-01-10', duration: 1 }]

    expect(monthsUnderScenario(months, deals, AT_LEAST_20)[0].components).toEqual({
      invoiced: 500,
      weightedSales: 1000,
    })
  })
})

describe('a deal with no probability of its own', () => {
  it("takes its stage's default, as Pipedrive's weighted value does", () => {
    const pipedrive = new PipedriveService('company')
    const deal = pipedrive.filterDealFields({ id: 2002, value: 143000, probability: null, stage_id: 4 }, { 4: 49 })

    expect(deal).toMatchObject({ probability: 49, probabilitySource: 'stage' })
  })
})
