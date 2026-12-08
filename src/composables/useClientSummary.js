import { tryOnScopeDispose } from '@vueuse/core'
import { ref } from 'vue'
import { requestJson } from '../lib/api-fetch.js'
import { useAuthStore } from '../stores/auth'

// QuickBooks takes ten requests at once per company, and one month makes up to four.
const MONTHS_IN_FLIGHT = 2

/**
 * Drill-down transactions a month at a time, from the same cache and fetchers as the drill-down
 * modal, so each month's client totals match its Clients tab. Months already loaded are kept, and a
 * month still loading when the period changes carries over rather than starting again.
 */
export function useClientSummary() {
  const authStore = useAuthStore()

  const transactionsByMonth = ref({})
  const pendingMonths = ref([])
  const activeMonths = ref([])
  // Months this load is fetching, so progress counts only what is new, not months already on hand.
  const fetchingCount = ref(0)
  const failedMonths = ref([])
  // monthKey -> when its oldest component was pulled from QuickBooks or Pipedrive.
  const fetchedAtByMonth = ref({})
  const loading = ref(false)
  let currentRun = 0
  // monthKey -> { promise, controller }
  const inFlight = new Map()

  function fetchMonth(monthKey, forceRefresh) {
    if (inFlight.has(monthKey)) return inFlight.get(monthKey).promise

    const controller = new AbortController()
    const params = new URLSearchParams({ month: monthKey })
    if (forceRefresh) params.append('_refresh', Date.now().toString())

    const promise = requestJson(`transaction-details-month?${params}`, {
      token: authStore.token,
      fallbackError: `Failed to load ${monthKey}`,
      signal: controller.signal,
    })
      .then((data) => {
        const [oldestFetchedAt = null] = Object.values(data.fetchedAt || {})
          .filter(Boolean)
          .sort()
        transactionsByMonth.value = {
          ...transactionsByMonth.value,
          [monthKey]: Object.values(data.transactions || {}).flat(),
        }
        fetchedAtByMonth.value = { ...fetchedAtByMonth.value, [monthKey]: oldestFetchedAt }
      })
      .finally(() => {
        if (inFlight.get(monthKey)?.promise === promise) inFlight.delete(monthKey)
      })

    inFlight.set(monthKey, { promise, controller })
    return promise
  }

  function abortWhere(shouldAbort) {
    for (const [monthKey, { controller }] of inFlight) {
      if (!shouldAbort(monthKey)) continue
      controller.abort()
      inFlight.delete(monthKey)
    }
  }

  async function load(monthKeys, forceRefresh = false) {
    const run = ++currentRun
    abortWhere((monthKey) => forceRefresh || !monthKeys.includes(monthKey))

    const needed = monthKeys.filter((monthKey) => forceRefresh || !transactionsByMonth.value[monthKey])
    // Months already on their way go first, so they hold their places among the months in flight.
    const queue = [
      ...needed.filter((monthKey) => inFlight.has(monthKey)),
      ...needed.filter((monthKey) => !inFlight.has(monthKey)),
    ]

    if (forceRefresh) {
      const kept = { ...transactionsByMonth.value }
      for (const monthKey of queue) delete kept[monthKey]
      transactionsByMonth.value = kept
    }

    pendingMonths.value = [...queue]
    activeMonths.value = []
    fetchingCount.value = queue.length
    failedMonths.value = []
    loading.value = queue.length > 0

    async function worker() {
      while (queue.length && run === currentRun) {
        const monthKey = queue.shift()
        activeMonths.value = [...activeMonths.value, monthKey]

        try {
          await fetchMonth(monthKey, forceRefresh)
        } catch (err) {
          if (run !== currentRun) return
          console.error(`Error loading client summary for ${monthKey}:`, err)
          failedMonths.value = [...failedMonths.value, monthKey]
        } finally {
          if (run === currentRun) {
            pendingMonths.value = pendingMonths.value.filter((month) => month !== monthKey)
            activeMonths.value = activeMonths.value.filter((month) => month !== monthKey)
          }
        }
      }
    }

    await Promise.all(Array.from({ length: MONTHS_IN_FLIGHT }, worker))
    if (run === currentRun) loading.value = false
  }

  tryOnScopeDispose(() => {
    currentRun++
    abortWhere(() => true)
  })

  return {
    transactionsByMonth,
    fetchedAtByMonth,
    pendingMonths,
    activeMonths,
    fetchingCount,
    failedMonths,
    loading,
    load,
  }
}
