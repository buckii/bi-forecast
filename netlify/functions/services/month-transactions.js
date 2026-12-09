const RevenueCalculator = require('./revenue-calculator.js')
const { getCachedTransactionDetails, cacheTransactionDetails } = require('./transaction-details-cache.js')
const { COMPONENT_NAMES, fetchMonthTransactions } = require('./transaction-components/index.js')

/**
 * Every component's transactions for one 'YYYY-MM' month: today's cached copy, with any missing component
 * fetched live and cached. `refresh` skips the cache; `staleBefore` refetches components cached before it.
 * @returns {Promise<{month: string, transactions: Record<string, object[]>, fetchedAt: Record<string, Date>}>}
 */
async function loadMonthTransactions(companyId, month, { refresh = false, staleBefore = null } = {}) {
  // The prefetch and the single-month drill-down key a month by its first day.
  const cacheKey = `${month}-01`
  const cached = refresh ? null : await getCachedTransactionDetails(companyId, cacheKey)
  const transactions = {}
  const fetchedAt = {}

  for (const component of COMPONENT_NAMES) {
    if (!cached?.transactions?.[component]) continue
    const componentFetchedAt = cached.fetchedAt[component] || cached.cachedAt
    if (staleBefore && new Date(componentFetchedAt) < staleBefore) continue
    transactions[component] = cached.transactions[component]
    fetchedAt[component] = componentFetchedAt
  }

  const missing = COMPONENT_NAMES.filter((component) => !transactions[component])
  if (missing.length) {
    const calculator = new RevenueCalculator(companyId)
    await calculator.loadClientAliases()

    const fetched = await Promise.all(missing.map((component) => fetchMonthTransactions(calculator, component, month)))
    const now = new Date()
    missing.forEach((component, index) => {
      transactions[component] = fetched[index]
      fetchedAt[component] = now
    })

    await cacheTransactionDetails(companyId, cacheKey, {
      transactions: Object.fromEntries(missing.map((component) => [component, transactions[component]])),
    })
  }

  return { month, transactions, fetchedAt }
}

module.exports = { loadMonthTransactions }
