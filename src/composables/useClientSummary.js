import { tryOnScopeDispose } from '@vueuse/core'
import { ref, watch } from 'vue'
import { requestJson } from '../lib/api-fetch.js'
import { columnKeyFor, columnKeysFor } from '../lib/month-keys.js'
import { isMonthKey } from '../lib/monthly-rows.js'
import { useAuthStore } from '../stores/auth'
import { useDealScenarioStore } from '../stores/dealScenario.js'

// QuickBooks takes ten requests at once per company, and one month or year makes up to four.
const REQUESTS_IN_FLIGHT = 2

/**
 * Drill-down transactions by month, from the same cache and fetchers as the drill-down modal, so each
 * month's client totals match its Clients tab. They load a month at a time, or twelve in one request
 * when grouped by year. Months already loaded are kept, and a request still running when the period
 * changes carries over rather than starting again.
 */
export function useClientSummary() {
  const authStore = useAuthStore()
  const dealScenario = useDealScenarioStore()

  const transactionsByMonth = ref({})
  const pendingMonths = ref([])
  // Load keys are what one request covers: 'YYYY-MM', or 'YYYY' when grouped by year.
  const activeKeys = ref([])
  const failedKeys = ref([])
  // Months this load is fetching, so progress counts only what is new, not months already on hand.
  const fetchingCount = ref(0)
  // monthKey -> when its oldest component was pulled from QuickBooks or Pipedrive.
  const fetchedAtByMonth = ref({})
  const loading = ref(false)
  let currentRun = 0
  // load key -> { promise, controller }
  const inFlight = new Map()
  let lastLoad = null

  function storeMonths(months) {
    const transactions = { ...transactionsByMonth.value }
    const fetchedAt = { ...fetchedAtByMonth.value }
    for (const { month, transactions: byComponent, fetchedAt: byComponentTime } of months) {
      transactions[month] = Object.values(byComponent || {}).flat()
      fetchedAt[month] =
        Object.values(byComponentTime || {})
          .filter(Boolean)
          .sort()[0] ?? null
    }
    transactionsByMonth.value = transactions
    fetchedAtByMonth.value = fetchedAt
  }

  function fetchKey(loadKey, forceRefresh) {
    if (inFlight.has(loadKey)) return inFlight.get(loadKey).promise

    const isYear = !isMonthKey(loadKey)
    const controller = new AbortController()
    const params = new URLSearchParams({ [isYear ? 'year' : 'month']: loadKey, ...dealScenario.params })
    if (forceRefresh) params.append('_refresh', Date.now().toString())

    const promise = requestJson(`transaction-details-${isYear ? 'year' : 'month'}?${params}`, {
      token: authStore.token,
      fallbackError: `Failed to load ${loadKey}`,
      signal: controller.signal,
    })
      .then((data) => storeMonths(isYear ? data.months : [{ ...data, month: loadKey }]))
      .finally(() => {
        if (inFlight.get(loadKey)?.promise === promise) inFlight.delete(loadKey)
      })

    inFlight.set(loadKey, { promise, controller })
    return promise
  }

  function abortWhere(shouldAbort) {
    for (const [loadKey, { controller }] of inFlight) {
      if (!shouldAbort(loadKey)) continue
      controller.abort()
      inFlight.delete(loadKey)
    }
  }

  async function load(monthKeys, { refresh = false, groupBy = 'month' } = {}) {
    lastLoad = { monthKeys, groupBy }
    const run = ++currentRun
    const wantedKeys = columnKeysFor(monthKeys, groupBy)
    abortWhere((loadKey) => refresh || !wantedKeys.includes(loadKey))

    const neededMonths = monthKeys.filter((monthKey) => refresh || !transactionsByMonth.value[monthKey])
    const neededKeys = columnKeysFor(neededMonths, groupBy)
    // Requests already on their way go first, so they hold their places among those in flight.
    const queue = [
      ...neededKeys.filter((loadKey) => inFlight.has(loadKey)),
      ...neededKeys.filter((loadKey) => !inFlight.has(loadKey)),
    ]

    if (refresh) {
      const kept = { ...transactionsByMonth.value }
      for (const monthKey of neededMonths) delete kept[monthKey]
      transactionsByMonth.value = kept
    }

    pendingMonths.value = neededMonths
    activeKeys.value = []
    fetchingCount.value = neededMonths.length
    failedKeys.value = []
    loading.value = queue.length > 0

    async function worker() {
      while (queue.length && run === currentRun) {
        const loadKey = queue.shift()
        activeKeys.value = [...activeKeys.value, loadKey]

        try {
          await fetchKey(loadKey, refresh)
        } catch (err) {
          if (run !== currentRun) return
          console.error(`Error loading client summary for ${loadKey}:`, err)
          failedKeys.value = [...failedKeys.value, loadKey]
        } finally {
          if (run === currentRun) {
            pendingMonths.value = pendingMonths.value.filter((month) => columnKeyFor(month, groupBy) !== loadKey)
            activeKeys.value = activeKeys.value.filter((key) => key !== loadKey)
          }
        }
      }
    }

    await Promise.all(Array.from({ length: REQUESTS_IN_FLIGHT }, worker))
    if (run === currentRun) loading.value = false
  }

  // Months loaded under another scenario carry other weighted sales, so they all load again.
  watch(
    () => JSON.stringify(dealScenario.params),
    () => {
      abortWhere(() => true)
      transactionsByMonth.value = {}
      fetchedAtByMonth.value = {}
      if (lastLoad) load(lastLoad.monthKeys, { groupBy: lastLoad.groupBy })
    },
  )

  tryOnScopeDispose(() => {
    currentRun++
    abortWhere(() => true)
  })

  return {
    transactionsByMonth,
    fetchedAtByMonth,
    pendingMonths,
    activeKeys,
    fetchingCount,
    failedKeys,
    loading,
    load,
  }
}
