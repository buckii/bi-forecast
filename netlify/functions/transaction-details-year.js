// transaction-details-month for all twelve months of a year, from one set of QuickBooks calls.
// Query: year (YYYY), optional _refresh, and a scenario for weighted sales (scenario, scenario_factor, scenario_min).

const { createHandler, HttpError } = require('./utils/handler.js')
const { parseScenario } = require('./services/deal-scenarios.js')
const { loadYearTransactions } = require('./services/month-transactions.js')

const YEAR = /^\d{4}$/

exports.handler = createHandler(
  { errorMessage: "Failed to get the year's transactions" },
  async ({ company, query }) => {
    const { year, _refresh: forceRefresh } = query
    if (!YEAR.test(year || '')) throw new HttpError('year is required, as YYYY', 400)

    return {
      months: await loadYearTransactions(company._id, year, {
        refresh: Boolean(forceRefresh),
        scenario: parseScenario(query),
      }),
    }
  },
)
