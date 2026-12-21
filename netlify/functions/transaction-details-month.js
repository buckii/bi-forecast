// Every revenue component's transactions for one month, for Revenue by Client.
// Query: month (YYYY-MM), optional _refresh, and a scenario for weighted sales (scenario, scenario_factor, scenario_min).

const { createHandler, HttpError } = require('./utils/handler.js')
const { parseScenario } = require('./services/deal-scenarios.js')
const { loadMonthTransactions } = require('./services/month-transactions.js')

const MONTH_KEY = /^\d{4}-\d{2}$/

exports.handler = createHandler(
  { errorMessage: "Failed to get the month's transactions" },
  async ({ company, query }) => {
    const { month, _refresh: forceRefresh } = query
    if (!MONTH_KEY.test(month || '')) throw new HttpError('month is required, as YYYY-MM', 400)

    return loadMonthTransactions(company._id, month, { refresh: Boolean(forceRefresh), scenario: parseScenario(query) })
  },
)
