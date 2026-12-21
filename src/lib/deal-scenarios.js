// What-if probabilities for open Pipedrive deals. The server applies them; this names them and builds the query.

export const SCENARIO_DEFAULTS = { type: 'actual', factor: 2, min: 20 }
export const FACTOR_LIMITS = { min: 1, max: 10 }
export const MIN_PROBABILITY_LIMITS = { min: 0, max: 100 }

export const isScenario = (scenario) => scenario.type === 'multiply' || scenario.type === 'threshold'

/** The query parameters the revenue endpoints take, none for actual. */
export function scenarioParams(scenario) {
  if (scenario.type === 'multiply') return { scenario: 'multiply', scenario_factor: String(scenario.factor) }
  if (scenario.type === 'threshold') return { scenario: 'threshold', scenario_min: String(scenario.min) }
  return {}
}

export function scenarioLabel(scenario) {
  if (scenario.type === 'multiply') return `Probabilities ×${scenario.factor}`
  if (scenario.type === 'threshold') return `Deals at ${scenario.min}% or more count as 100%`
  return 'Actual probabilities'
}
