// Every revenue component's transactions for one month, for Revenue by Client.
// Query: month (YYYY-MM), optional _refresh.

const { createHandler, HttpError } = require('./utils/handler.js')
const RevenueCalculator = require('./services/revenue-calculator.js')
const { getCachedTransactionDetails, cacheTransactionDetails } = require('./services/transaction-details-cache.js')
const { COMPONENT_NAMES, fetchMonthTransactions } = require('./services/transaction-components/index.js')

const MONTH_KEY = /^\d{4}-\d{2}$/

exports.handler = createHandler(
  { errorMessage: "Failed to get the month's transactions" },
  async ({ company, query }) => {
    const { month, _refresh: forceRefresh } = query
    if (!MONTH_KEY.test(month || '')) throw new HttpError('month is required, as YYYY-MM', 400)

    // The prefetch and the single-month drill-down key a month by its first day.
    const cacheKey = `${month}-01`
    const cached = forceRefresh ? null : await getCachedTransactionDetails(company._id, cacheKey)
    const transactions = {}
    const fetchedAt = {}

    for (const component of COMPONENT_NAMES) {
      if (!cached?.transactions?.[component]) continue
      transactions[component] = cached.transactions[component]
      fetchedAt[component] = cached.fetchedAt[component] || cached.cachedAt
    }

    const missing = COMPONENT_NAMES.filter((component) => !transactions[component])
    if (missing.length) {
      const calculator = new RevenueCalculator(company._id)
      await calculator.loadClientAliases()

      const fetched = await Promise.all(
        missing.map((component) => fetchMonthTransactions(calculator, component, month)),
      )
      const now = new Date()
      missing.forEach((component, index) => {
        transactions[component] = fetched[index]
        fetchedAt[component] = now
      })

      await cacheTransactionDetails(company._id, cacheKey, {
        transactions: Object.fromEntries(missing.map((component) => [component, transactions[component]])),
      })
    }

    return { month, transactions, fetchedAt }
  },
)
