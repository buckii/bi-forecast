import { computed, ref, watch } from 'vue'
import { requestJson } from '../lib/api-fetch.js'
import { useAuthStore } from '../stores/auth'

const DEFAULT_YEARS_SHOWN = 5
const MAX_IN_FLIGHT = 4

/**
 * The selected year range and each year's Profit and Loss by client. Every year loads on its own, so
 * the page fills in as they land. The year before the range is loaded too, for the first year's growth.
 */
export function useRevenueByYear() {
  const authStore = useAuthStore()
  const currentYear = new Date().getFullYear()

  const startYear = ref(currentYear - DEFAULT_YEARS_SHOWN + 1)
  const endYear = ref(currentYear)
  const years = computed(() =>
    Array.from({ length: endYear.value - startYear.value + 1 }, (_unused, offset) => startYear.value + offset),
  )

  // year -> { data: object|null, error: string }
  const results = ref({})
  let currentRun = 0

  async function fetchYear(year, run) {
    try {
      const data = await requestJson(`revenue-by-year?year=${year}`, {
        token: authStore.token,
        fallbackError: `Failed to load ${year}`,
      })
      if (!Array.isArray(data?.clients) || !Array.isArray(data?.accounts)) throw new Error('Unexpected response')
      if (run === currentRun) results.value[year] = { data, error: '' }
    } catch (err) {
      if (run !== currentRun) return
      console.error(`Error loading revenue for ${year}:`, err)
      results.value[year] = { data: null, error: err.message }
    }
  }

  /** Loads the years not loaded yet, or every year when `refresh` is set. `quiet` keeps what is shown meanwhile. */
  async function load({ refresh = false, quiet = false } = {}) {
    const run = ++currentRun
    const wanted = [startYear.value - 1, ...years.value]
    const queue = wanted.filter((year) => refresh || !results.value[year]?.data)

    for (const year of queue) {
      if (!quiet || !results.value[year]?.data) results.value[year] = { data: null, error: '' }
    }

    const worker = async () => {
      while (queue.length && run === currentRun) await fetchYear(queue.shift(), run)
    }
    await Promise.all(Array.from({ length: Math.min(MAX_IN_FLIGHT, queue.length) }, worker))
  }

  const isLoading = (year) => {
    const result = results.value[year]
    return !result || (!result.data && !result.error)
  }
  const loading = computed(() => [startYear.value - 1, ...years.value].some(isLoading))

  watch([startYear, endYear], ([start, end], [previousStart]) => {
    if (start > end) {
      if (start !== previousStart) endYear.value = start
      else startYear.value = end
      return
    }
    load()
  })

  return { startYear, endYear, currentYear, years, results, loading, isLoading, load }
}
