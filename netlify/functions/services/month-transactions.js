const RevenueCalculator = require('./revenue-calculator.js')
const { getCachedTransactionDetails, cacheTransactionDetails } = require('./transaction-details-cache.js')
const { withinDates } = require('./qb-records.js')
const { COMPONENT_NAMES, fetchMonthTransactions } = require('./transaction-components/index.js')
const { applyScenario } = require('./transaction-components/pipedrive.js')

/**
 * Every component's transactions for one 'YYYY-MM' month: today's cached copy, with any missing component
 * fetched live and cached. `refresh` skips the cache; `staleBefore` refetches components cached before it.
 * `scenario` recomputes weighted sales after caching, so the cache holds only actual numbers.
 * `calculator` is one already set up to share its fetches between months.
 * @returns {Promise<{month: string, transactions: Record<string, object[]>, fetchedAt: Record<string, Date>}>}
 */
async function loadMonthTransactions(
  companyId,
  month,
  { refresh = false, staleBefore = null, calculator = null, scenario = null } = {},
) {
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
    const source = calculator || new RevenueCalculator(companyId)
    await source.loadClientAliases()

    const fetched = await Promise.all(missing.map((component) => fetchMonthTransactions(source, component, month)))
    const now = new Date()
    missing.forEach((component, index) => {
      transactions[component] = fetched[index]
      fetchedAt[component] = now
    })

    await cacheTransactionDetails(companyId, cacheKey, {
      transactions: Object.fromEntries(missing.map((component) => [component, transactions[component]])),
    })
  }

  transactions.weightedSales = applyScenario(transactions.weightedSales, scenario, month)
  return { month, transactions, fetchedAt }
}

/** Wraps a fetch so each distinct set of arguments is requested once. */
function fetchOnce(fetch) {
  const requests = new Map()
  return (...args) => {
    const key = args.join('|')
    if (!requests.has(key)) requests.set(key, fetch(...args))
    return requests.get(key)
  }
}

/** Makes every month of `year` read from one fetch of the whole year, so twelve months cost what one does. */
function shareYearFetches(calculator, year) {
  const { qbo, pipedrive } = calculator
  const yearStart = `${year}-01-01`
  const yearEnd = `${year}-12-31`

  for (const method of ['getInvoices', 'getJournalEntries', 'getDelayedCharges']) {
    const fetchRange = fetchOnce(qbo[method].bind(qbo))
    qbo[method] = async (startDate, endDate) => {
      if (startDate < yearStart || endDate > yearEnd) return fetchRange(startDate, endDate)
      return withinDates(await fetchRange(yearStart, yearEnd), startDate, endDate)
    }
  }
  pipedrive.getWonUnscheduledDeals = fetchOnce(pipedrive.getWonUnscheduledDeals.bind(pipedrive))
  calculator.getCachedPipedriveData = fetchOnce(calculator.getCachedPipedriveData.bind(calculator))
  return calculator
}

/** Every month of a 'YYYY' year, each the same as loadMonthTransactions returns and cached the same way. */
async function loadYearTransactions(companyId, year, { refresh = false, scenario = null } = {}) {
  const calculator = shareYearFetches(new RevenueCalculator(companyId), year)
  await calculator.loadClientAliases()

  const monthKeys = Array.from({ length: 12 }, (_unused, index) => `${year}-${String(index + 1).padStart(2, '0')}`)
  return Promise.all(
    monthKeys.map((month) => loadMonthTransactions(companyId, month, { refresh, calculator, scenario })),
  )
}

module.exports = { loadMonthTransactions, loadYearTransactions, shareYearFetches }
