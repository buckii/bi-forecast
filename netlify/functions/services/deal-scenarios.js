// What-if probabilities for open Pipedrive deals (weighted sales). "actual" is Pipedrive's own numbers.

const SCENARIO_TYPES = ['actual', 'multiply', 'threshold']
const FACTOR_RANGE = { min: 1, max: 10, fallback: 2 }
const MIN_PROBABILITY_RANGE = { min: 0, max: 100, fallback: 20 }

const ACTUAL = Object.freeze({ type: 'actual' })

function badScenario(message) {
  const err = new Error(message)
  err.statusCode = 400
  return err
}

/** A number from a query string or a tool argument, inside a range. */
function numberInRange(value, field, { min, max, fallback }) {
  if (value === undefined || value === null || value === '') return fallback
  const number = typeof value === 'string' ? Number(value) : value
  if (typeof number !== 'number' || !Number.isFinite(number) || number < min || number > max) {
    throw badScenario(`${field} must be a number from ${min} to ${max}`)
  }
  return number
}

/**
 * The scenario named by `scenario`, `scenario_factor` and `scenario_min`, from a query string or tool arguments.
 * @returns {{type: 'actual'} | {type: 'multiply', factor: number} | {type: 'threshold', min: number}}
 */
function parseScenario({ scenario, scenario_factor: factor, scenario_min: min } = {}) {
  if (scenario === undefined || scenario === null || scenario === '') return ACTUAL
  if (!SCENARIO_TYPES.includes(scenario)) throw badScenario(`scenario must be one of ${SCENARIO_TYPES.join(', ')}`)

  if (scenario === 'multiply') {
    return { type: 'multiply', factor: numberInRange(factor, 'scenario_factor', FACTOR_RANGE) }
  }
  if (scenario === 'threshold') {
    return { type: 'threshold', min: numberInRange(min, 'scenario_min', MIN_PROBABILITY_RANGE) }
  }
  return ACTUAL
}

const isActual = (scenario) => !scenario || scenario.type === 'actual'

/** A deal's probability, in percent, under a scenario. */
function scenarioProbability(probability, scenario) {
  const own = probability || 0
  if (scenario?.type === 'multiply') return Math.min(100, own * scenario.factor)
  if (scenario?.type === 'threshold') return own >= scenario.min ? 100 : own
  return own
}

function describeScenario(scenario) {
  if (scenario?.type === 'multiply') return `×${scenario.factor} probabilities`
  if (scenario?.type === 'threshold') return `deals at ${scenario.min}% or more count as 100%`
  return 'actual'
}

/** What an answer says it applied, in the tool's own argument names. */
function scenarioEcho(scenario) {
  if (scenario?.type === 'multiply') return { scenario: 'multiply', scenario_factor: scenario.factor }
  if (scenario?.type === 'threshold') return { scenario: 'threshold', scenario_min: scenario.min }
  return { scenario: 'actual' }
}

module.exports = { ACTUAL, isActual, parseScenario, scenarioProbability, describeScenario, scenarioEcho }
