<template>
  <AppLayout>
    <div class="space-y-6">
      <div class="flex flex-col lg:flex-row justify-between items-start lg:items-end gap-4">
        <div>
          <h1 class="text-2xl font-bold text-gray-900 dark:text-gray-100">Revenue by Year</h1>
          <p class="text-sm text-gray-500 dark:text-gray-400">
            Calendar years from the QuickBooks Profit and Loss, accrual basis.
          </p>
        </div>

        <div class="flex flex-wrap items-end gap-2">
          <div v-for="picker in rangePickers" :key="picker.id">
            <label :for="picker.id" class="block text-xs font-medium text-gray-500 dark:text-gray-400 mb-1">
              {{ picker.label }}
            </label>
            <select :id="picker.id" v-model.number="picker.model.value" :class="SELECT_CLASSES">
              <option v-for="year in yearOptions" :key="year" :value="year">{{ year }}</option>
            </select>
          </div>
          <button class="btn-secondary" :disabled="loading" @click="load({ refresh: true })">Refresh</button>
          <ExportMenu :options="exportOptions" :disabled="!loadedColumns.length" />
        </div>
      </div>

      <p v-for="year in tieOutProblems" :key="year.year" role="alert" class="text-sm text-red-600 dark:text-red-400">
        {{ year.year }} does not add up: the income accounts total {{ formatCurrencyCents(year.total) }} but QuickBooks
        reports {{ formatCurrencyCents(year.quickBooksTotal) }}.
      </p>

      <div v-if="isEmpty" class="card text-sm text-gray-600 dark:text-gray-300">
        No income in QuickBooks for {{ startYear }}–{{ endYear }}.
      </div>

      <template v-else>
        <section class="card space-y-4" aria-labelledby="summary-heading">
          <h2 id="summary-heading" class="sr-only">Summary by year</h2>
          <YearlySummaryTable
            :columns="columns"
            :categories="summaryCategories"
            :headcounts="headcounts"
            :current-year="currentYear"
            @update:headcount="setHeadcount"
          />
          <div class="flex flex-wrap items-center justify-between gap-3">
            <p v-if="missingHeadcount" class="text-sm text-gray-500 dark:text-gray-400">
              Enter average headcount for a year to see revenue per employee.
            </p>
            <button
              v-if="headcountDirty || savingHeadcount"
              class="btn-primary ml-auto"
              :disabled="savingHeadcount"
              @click="saveHeadcounts"
            >
              {{ savingHeadcount ? 'Saving…' : 'Save headcount' }}
            </button>
          </div>
        </section>

        <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <StackedYearChart title="New vs existing clients" :years="years" :series="clientSeries" />
          <StackedYearChart title="Revenue by type" :years="years" :series="typeSeries" />
        </div>

        <section v-if="selectedData" class="card space-y-4" aria-labelledby="clients-heading">
          <div class="flex flex-wrap items-end justify-between gap-3">
            <h2 id="clients-heading" class="text-lg font-semibold text-gray-900 dark:text-gray-100">
              Clients in {{ selectedYear }}
            </h2>
            <div>
              <label for="detail-year" class="block text-xs font-medium text-gray-500 dark:text-gray-400 mb-1">
                Year
              </label>
              <select
                id="detail-year"
                :value="selectedYear"
                :class="SELECT_CLASSES"
                @change="pickedYear = Number($event.target.value)"
              >
                <option v-for="year in loadedYears" :key="year" :value="year">{{ year }}</option>
              </select>
            </div>
          </div>
          <YearClientsTable v-if="selectedClients" :clients="selectedClients" :categories="clientCategories" />
          <p v-else class="text-sm text-gray-500 dark:text-gray-400">
            {{ selectedYear - 1 }} has not loaded, so clients cannot be marked new or existing yet.
          </p>
        </section>

        <section v-if="selectedData" class="card space-y-3" aria-labelledby="accounts-heading">
          <h2 id="accounts-heading" class="text-lg font-semibold text-gray-900 dark:text-gray-100">
            Accounts in {{ selectedYear }}
          </h2>
          <p class="text-sm text-gray-500 dark:text-gray-400">
            Each QuickBooks income account counts toward one type. Change one here and every year updates.
          </p>
          <ul class="divide-y divide-gray-100 dark:divide-gray-700">
            <li
              v-for="account in sortedAccounts"
              :key="account.id"
              class="flex flex-col sm:flex-row sm:items-center gap-2 py-2 text-sm"
            >
              <span class="flex-1 min-w-0 break-words text-gray-900 dark:text-gray-100">{{ account.name }}</span>
              <span class="tabular-nums text-gray-700 dark:text-gray-300 sm:w-28 sm:text-right">
                {{ formatWholeDollars(account.total) }}
              </span>
              <select
                :aria-label="`Type for ${account.name}`"
                :value="account.category"
                :disabled="updatingTypes"
                :class="[SELECT_CLASSES, 'sm:w-48']"
                @change="changeCategory(account, $event.target)"
              >
                <option v-for="category in REVENUE_CATEGORIES" :key="category.value" :value="category.value">
                  {{ category.label }}{{ category.value === account.defaultCategory ? ' (default)' : '' }}
                </option>
              </select>
            </li>
          </ul>
        </section>
      </template>
    </div>
    <ToastContainer />
  </AppLayout>
</template>

<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { onBeforeRouteLeave } from 'vue-router'
import AppLayout from '../components/AppLayout.vue'
import ExportMenu from '../components/ExportMenu.vue'
import StackedYearChart from '../components/StackedYearChart.vue'
import ToastContainer from '../components/ToastContainer.vue'
import YearClientsTable from '../components/YearClientsTable.vue'
import YearlySummaryTable from '../components/YearlySummaryTable.vue'
import { useRevenueByYear } from '../composables/useRevenueByYear.js'
import { useRevenueSettings } from '../composables/useRevenueSettings.js'
import { downloadCsv, toCsv } from '../lib/csv.js'
import { formatCurrencyCents, formatWholeDollars } from '../lib/format.js'
import { CLIENT_GROUPS, REVENUE_CATEGORIES } from '../lib/revenue-categories.js'
import { classifyClients, growthPercent, summarizeYear, summaryRowGroups } from '../lib/yearly-revenue.js'
import { useAuthStore } from '../stores/auth'

const SELECT_CLASSES =
  'block rounded-lg border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-sm font-medium text-gray-900 dark:text-gray-100 py-2 pl-3 pr-9 shadow-sm focus:border-primary-500 focus:ring-primary-500 disabled:opacity-50'
const YEARS_FORWARD = 3
// How far back the pickers go until the first year is set in Settings.
const DEFAULT_YEARS_BACK = 14
const TIE_OUT_TOLERANCE = 1
const ZERO_TOLERANCE = 0.5
const OPTIONAL_CATEGORIES = ['other', 'discounts']

const authStore = useAuthStore()
const { startYear, endYear, currentYear, years, results, loading, isLoading, load } = useRevenueByYear()
const { headcountText, headcountFor, headcountDirty, setHeadcount, saveHeadcounts, savingHeadcount, saveCategory } =
  useRevenueSettings(years)

const yearOptions = computed(() => {
  const firstYear = authStore.company?.settings?.firstYear ?? currentYear - DEFAULT_YEARS_BACK
  const first = Math.min(firstYear, startYear.value)
  return Array.from({ length: currentYear + YEARS_FORWARD - first + 1 }, (_unused, offset) => first + offset)
})
const rangePickers = [
  { id: 'year-range-start', label: 'From', model: startYear },
  { id: 'year-range-end', label: 'To', model: endYear },
]

const dataFor = (year) => results.value[year]?.data || null

const columns = computed(() =>
  years.value.map((year) => {
    const data = dataFor(year)
    const prior = dataFor(year - 1)
    return {
      year,
      loading: isLoading(year),
      error: results.value[year]?.error || '',
      priorLoading: isLoading(year - 1),
      summary: data ? summarizeYear(data, prior, headcountFor(year)) : null,
      growth: data && prior ? growthPercent(data.total, prior.total) : null,
    }
  }),
)
const loadedColumns = computed(() => columns.value.filter((column) => column.summary))
const loadedYears = computed(() => loadedColumns.value.map((column) => column.year))

const isEmpty = computed(
  () =>
    !loading.value &&
    loadedColumns.value.length === years.value.length &&
    years.value.every((year) => !dataFor(year).accounts.length),
)

const tieOutProblems = computed(() =>
  loadedYears.value.map(dataFor).filter((data) => Math.abs(data.total - data.quickBooksTotal) > TIE_OUT_TOLERANCE),
)

const summaryCategories = computed(() =>
  REVENUE_CATEGORIES.filter(
    (category) =>
      !OPTIONAL_CATEGORIES.includes(category.value) ||
      loadedColumns.value.some((column) => Math.abs(column.summary.categories[category.value]) >= ZERO_TOLERANCE),
  ),
)

const headcounts = computed(() => Object.fromEntries(years.value.map((year) => [year, headcountText(year)])))
const missingHeadcount = computed(() => years.value.some((year) => headcountFor(year) === null))

const seriesFor = (items, valueOf) =>
  items.map((item) => ({
    label: item.label,
    color: item.chartColor,
    values: columns.value.map((column) => (column.summary ? valueOf(column.summary, item.value) : null)),
  }))
const clientSeries = computed(() => seriesFor(CLIENT_GROUPS, (summary, group) => summary[`${group}Revenue`]))
const typeSeries = computed(() =>
  seriesFor(summaryCategories.value, (summary, category) => summary.categories[category]),
)

const pickedYear = ref(null)
const selectedYear = computed(
  () =>
    [pickedYear.value, currentYear].find((year) => loadedYears.value.includes(year)) ??
    loadedYears.value.at(-1) ??
    null,
)
const selectedData = computed(() => (selectedYear.value ? dataFor(selectedYear.value) : null))
const selectedClients = computed(() =>
  selectedData.value ? classifyClients(selectedData.value, dataFor(selectedYear.value - 1)) : null,
)
const clientCategories = computed(() =>
  REVENUE_CATEGORIES.filter((category) =>
    (selectedClients.value || []).some((client) => Math.abs(client.categories[category.value]) >= ZERO_TOLERANCE),
  ),
)
const sortedAccounts = computed(() =>
  [...(selectedData.value?.accounts || [])].sort((a, b) => a.name.localeCompare(b.name)),
)

const updatingTypes = ref(false)
async function changeCategory(account, select) {
  updatingTypes.value = true
  try {
    if (await saveCategory(account, select.value)) await load({ refresh: true, quiet: true })
    else select.value = account.category
  } finally {
    updatingTypes.value = false
  }
}

function exportCsv() {
  const csvValue = (column, row) => {
    if (row.kind === 'headcount') return headcountFor(column.year) ?? ''
    if (!column.summary) return ''
    const value = row.value(column)
    if (value === null) return ''
    return row.kind === 'money' ? Math.round(value) : row.kind === 'growth' ? value.toFixed(1) : value
  }
  const rows = summaryRowGroups(summaryCategories.value).flatMap((group) =>
    group.rows.map((row) => [
      row.kind === 'growth' ? `${row.label} (%)` : row.label,
      ...columns.value.map((column) => csvValue(column, row)),
    ]),
  )
  downloadCsv(`revenue-by-year-${startYear.value}-${endYear.value}.csv`, toCsv(['', ...years.value], rows))
}
const exportOptions = [{ label: 'Download CSV', action: exportCsv }]

const DISCARD_PROMPT = 'Discard your headcount changes?'
onBeforeRouteLeave(() => !headcountDirty.value || window.confirm(DISCARD_PROMPT))
function warnBeforeUnload(event) {
  if (!headcountDirty.value) return
  event.preventDefault()
  event.returnValue = DISCARD_PROMPT
}

onMounted(() => {
  load()
  window.addEventListener('beforeunload', warnBeforeUnload)
})
onUnmounted(() => window.removeEventListener('beforeunload', warnBeforeUnload))
</script>
