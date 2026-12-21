<template>
  <AppLayout>
    <div class="monthly-summary-report space-y-6">
      <div class="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
        <div>
          <h1 class="text-2xl font-bold text-gray-900 dark:text-gray-100">
            Revenue by Client<span class="hidden print:inline"> · {{ periodLabel }}</span>
          </h1>
          <p class="text-sm text-gray-500 dark:text-gray-400 print:hidden">
            Totals by month or year, grouped like the Clients tab, so journal entries sit with the client's invoices.
          </p>
          <p class="hidden print:block text-sm">
            {{ units === 'points' ? 'Points' : 'Dollars' }} · Includes {{ includedTypeLabels }}
          </p>
        </div>

        <div class="flex flex-wrap items-center gap-2 print:hidden">
          <button v-if="period" class="btn-secondary" :disabled="loading" @click="loadPeriod({ refresh: true })">
            Refresh
          </button>

          <ExportMenu
            :options="exportOptions"
            :disabled="!rows.length || loading || failedKeys.length > 0"
            :busy="creatingSheet"
            busy-label="Creating sheet…"
          />
        </div>
      </div>

      <div class="flex flex-wrap items-end gap-2 print:hidden">
        <MonthRangePicker
          v-model:start="startMonth"
          v-model:end="endMonth"
          :year-ranges="yearRanges(firstYear)"
          @choose-years="groupBy = 'year'"
          @choose-range="showPeriod"
        >
          <template v-if="!firstYear" #year-ranges-note>
            <RouterLink to="/settings" class="text-xs text-primary-600 dark:text-primary-400 underline">
              Set the first year in Settings to add All Years
            </RouterLink>
          </template>
        </MonthRangePicker>
        <button class="btn-primary" :disabled="isPeriodShown" @click="showPeriod">Load</button>
      </div>

      <p v-if="sheetUrl" role="status" class="text-sm text-gray-700 dark:text-gray-300 print:hidden">
        Your Google Sheet is ready.
        <a :href="sheetUrl" target="_blank" rel="noopener" class="text-primary-600 dark:text-primary-400 underline">
          Open it
        </a>
      </p>

      <div class="card space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-3 print:hidden">
          <TypeFilterPills
            :enabled-types="enabledTypes"
            :all-enabled="allEnabled"
            @toggle="toggleType"
            @toggle-all="toggleAll"
          />
          <div class="flex flex-wrap items-center gap-3">
            <SegmentedToggle v-model="groupBy" label="Group by" :options="GROUP_OPTIONS" />
            <SegmentedToggle v-model="units" label="Show" :options="UNIT_OPTIONS" />
          </div>
        </div>

        <div v-if="loading" role="status" class="space-y-1.5 print:hidden">
          <div class="flex flex-wrap justify-between gap-x-4 text-sm text-gray-600 dark:text-gray-300">
            <span>{{ activeLabel }}</span>
            <span class="tabular-nums">
              {{ loadedCount }} of {{ fetchingCount }} {{ fetchingCount === 1 ? 'month' : 'months' }} loaded
            </span>
          </div>
          <div
            role="progressbar"
            aria-label="Months loaded"
            aria-valuemin="0"
            :aria-valuemax="fetchingCount"
            :aria-valuenow="loadedCount"
            class="h-2 rounded-full bg-gray-200 dark:bg-gray-700 overflow-hidden"
          >
            <div
              class="h-full rounded-full bg-primary-600 transition-[width] duration-300"
              :style="{ width: `${(loadedCount / fetchingCount) * 100}%` }"
            />
          </div>
        </div>
        <p v-if="!loading && dataAsOf.oldest" class="text-xs text-gray-500 dark:text-gray-400">
          Data as of {{ formatDateTime(dataAsOf.oldest)
          }}<template v-if="dataAsOf.isMixed">
            (oldest month; some are newer, up to {{ formatDateTime(dataAsOf.newest) }}. Refresh to update them
            all.)</template
          >
        </p>
        <p v-if="failedKeys.length" role="alert" class="text-sm text-red-600 dark:text-red-400">
          Could not load {{ failedKeys.map(formatPeriod).join(', ') }}. Those columns are incomplete, and export is off
          until everything loads.
          <button type="button" class="underline font-medium" @click="loadPeriod()">Retry</button>
        </p>
        <p v-if="partialYears.length" class="text-xs text-gray-500 dark:text-gray-400">
          {{ partialYears.join(' and ') }} {{ partialYears.length > 1 ? 'are partial years' : 'is a partial year' }}:
          the range is {{ periodLabel }}.
        </p>

        <p v-if="invoiceDatesFailed" role="alert" class="text-sm text-red-600 dark:text-red-400">
          First and last invoice dates did not load, so nothing is highlighted. Refresh to retry.
        </p>
        <div
          v-else-if="period && invoiceDates"
          class="flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-600 dark:text-gray-300"
        >
          <span class="inline-flex items-center gap-1.5">
            <span class="w-6 h-4" :class="MARK_STYLES.first.cell" aria-hidden="true" />
            First revenue
          </span>
          <span class="inline-flex items-center gap-1.5">
            <span class="w-6 h-4" :class="MARK_STYLES.last.cell" aria-hidden="true" />
            Last revenue, with nothing planned and no open deals
          </span>
        </div>

        <p v-if="!period" class="py-8 text-center text-sm text-gray-500 dark:text-gray-400">
          Choose the dates to show, then press Load.
        </p>

        <MonthlySummaryTable
          v-else
          ref="table"
          :rows="rows"
          label-field="client"
          label-header="Client"
          :column-keys="columnKeys"
          :pending-columns="columnKeysFor(pendingMonths, groupBy)"
          :loading="loading"
          :sort-by="sortBy"
          :sort-direction="sortDirection"
          :format-cell="formatCell"
          :format-value="formatValue"
          :empty-message="`No revenue for ${periodLabel} with the selected types.`"
          :cell-mark="cellMark"
          selectable
          ranked
          @sort="toggleSort"
          @select="selectedClient = $event"
        />
      </div>
    </div>

    <ClientDrilldownModal
      :is-open="Boolean(selectedClient)"
      :client="selectedClient"
      :period-label="periodLabel"
      :month-keys="monthKeys"
      :group-by="groupBy"
      :transactions-by-month="transactionsByMonth"
      :pending-months="pendingMonths"
      :initial-types="enabledTypes"
      :format-cell="formatCell"
      :format-value="formatValue"
      @close="selectedClient = ''"
    />
    <ToastContainer />
  </AppLayout>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import AppLayout from '../components/AppLayout.vue'
import ClientDrilldownModal from '../components/ClientDrilldownModal.vue'
import ExportMenu from '../components/ExportMenu.vue'
import MonthlySummaryTable, { MARK_STYLES } from '../components/MonthlySummaryTable.vue'
import MonthRangePicker from '../components/MonthRangePicker.vue'
import SegmentedToggle from '../components/SegmentedToggle.vue'
import ToastContainer from '../components/ToastContainer.vue'
import TypeFilterPills from '../components/TypeFilterPills.vue'
import { requestJson } from '../lib/api-fetch.js'
import { tenureColumns } from '../lib/client-tenure.js'
import { hasAmount, monthlyClientRows } from '../lib/client-totals.js'
import { formatDateTime, formatMonth, formatPeriod, formatPoints, formatWholeDollars } from '../lib/format.js'
import { preloadGoogleSheets } from '../lib/google-sheets.js'
import { isColumnKey, monthlyTotals, sortMonthlyRows } from '../lib/monthly-rows.js'
import { columnKeysFor, isSelectableMonth, monthsBetween, twoQuarterPeriod, yearRanges } from '../lib/month-keys.js'
import { TRANSACTION_TYPES } from '../lib/transaction-types.js'
import { useClientSummary } from '../composables/useClientSummary.js'
import { useMonthlySummaryExport } from '../composables/useMonthlySummaryExport.js'
import { useTypeFilter } from '../composables/useTypeFilter.js'
import { useAuthStore } from '../stores/auth'
import { useRevenueStore } from '../stores/revenue'

const DEFAULT_PRICE_PER_POINT = 550
const UNIT_OPTIONS = [
  { value: 'dollars', label: '$' },
  { value: 'points', label: 'Points' },
]

const GROUP_OPTIONS = [
  { value: 'month', label: 'Month' },
  { value: 'year', label: 'Year' },
]

const authStore = useAuthStore()
const revenueStore = useRevenueStore()
const route = useRoute()
const router = useRouter()

// A range in the link was chosen already, so it loads straight away.
const { start: linkedStart, end: linkedEnd } = route.query
const linkedPeriod =
  isSelectableMonth(linkedStart) && isSelectableMonth(linkedEnd) && linkedStart <= linkedEnd
    ? { start: linkedStart, end: linkedEnd }
    : null

const defaultPeriod = twoQuarterPeriod()
const startMonth = ref(linkedPeriod?.start ?? defaultPeriod.start)
const endMonth = ref(linkedPeriod?.end ?? defaultPeriod.end)
// The months in the table, set by Load, so picking a range costs nothing until it is asked for.
const period = ref(linkedPeriod)
const monthKeys = computed(() => (period.value ? monthsBetween(period.value.start, period.value.end) : []))
const periodLabel = computed(() =>
  period.value ? `${formatMonth(period.value.start)} – ${formatMonth(period.value.end)}` : '',
)
const firstYear = computed(() => authStore.company?.settings?.firstYear)

const groupBy = ref(route.query.group === 'year' ? 'year' : 'month')
const columnKeys = computed(() => columnKeysFor(monthKeys.value, groupBy.value))
// Years the range only partly covers, so a low total is not read as a bad year.
const partialYears = computed(() => {
  if (groupBy.value !== 'year' || !period.value) return []
  const { start, end } = period.value
  const partial = [!start.endsWith('-01') && start.slice(0, 4), !end.endsWith('-12') && end.slice(0, 4)]
  return [...new Set(partial.filter(Boolean))]
})

const isPeriodShown = computed(() => period.value?.start === startMonth.value && period.value?.end === endMonth.value)

function showPeriod() {
  period.value = { start: startMonth.value, end: endMonth.value }
  saveToUrl()
}

function saveToUrl() {
  router.replace({ query: { ...route.query, ...period.value, group: groupBy.value } })
}

const table = ref(null)

const units = ref('dollars')
const pricePerPoint = computed(() => authStore.company?.settings?.pricePerPoint || DEFAULT_PRICE_PER_POINT)

const selectedClient = ref('')

const { transactionsByMonth, fetchedAtByMonth, pendingMonths, activeKeys, fetchingCount, failedKeys, loading, load } =
  useClientSummary()

// client -> { first, last } invoice dates over all time, so a short range still marks them correctly.
const invoiceDates = ref(null)
const invoiceDatesFailed = ref(false)

async function loadInvoiceDates() {
  invoiceDatesFailed.value = false
  try {
    const data = await requestJson('client-invoice-dates', { token: authStore.token })
    invoiceDates.value = data.clients
  } catch (err) {
    console.error('Error loading client invoice dates:', err)
    invoiceDatesFailed.value = true
  }
}

// client -> its first and last columns. Counts every type, so hiding one never makes a client look gone.
const tenureByClient = computed(() => {
  if (!invoiceDates.value || loading.value || failedKeys.value.length) return new Map()
  const everyType = Object.fromEntries(TRANSACTION_TYPES.map((type) => [type.value, true]))
  return new Map(
    monthlyClientRows(transactionsByMonth.value, monthKeys.value, everyType, groupBy.value).map((row) => [
      row.client,
      tenureColumns(row, invoiceDates.value[row.client], groupBy.value),
    ]),
  )
})

function cellMark(row, columnKey) {
  const { first, last } = tenureByClient.value.get(row.client) || {}
  if (first === columnKey && last === columnKey) return 'both'
  if (first === columnKey) return 'first'
  return last === columnKey ? 'last' : null
}

async function loadPeriod({ refresh = false } = {}) {
  await load(monthKeys.value, { groupBy: groupBy.value, refresh })
  // After the months, so it reads them from the cache they just filled.
  if (period.value && !loading.value && (refresh || !invoiceDates.value)) loadInvoiceDates()
}

const loadedCount = computed(() => fetchingCount.value - pendingMonths.value.length)
const activeLabel = computed(() =>
  activeKeys.value.length
    ? `Fetching ${activeKeys.value.map(formatPeriod).join(' and ')} from QuickBooks and Pipedrive`
    : 'Starting…',
)
const { enabledTypes, sortBy, sortDirection, allEnabled, toggleAll, toggleType, toggleSort } = useTypeFilter(
  revenueStore.includeWeightedSales,
)

const rows = computed(() =>
  sortMonthlyRows(
    monthlyClientRows(transactionsByMonth.value, monthKeys.value, enabledTypes.value, groupBy.value),
    sortBy.value,
    sortDirection.value,
    'client',
  ),
)

const totals = computed(() => monthlyTotals(rows.value, columnKeys.value))

// Months pulled within a minute of each other count as one refresh.
const SAME_REFRESH_MS = 60 * 1000

/** When the oldest month in view was pulled, and whether other months are newer. */
const dataAsOf = computed(() => {
  const times = monthKeys.value
    .map((monthKey) => fetchedAtByMonth.value[monthKey])
    .filter(Boolean)
    .map((time) => new Date(time).getTime())
  if (!times.length) return { oldest: null, newest: null, isMixed: false }

  const oldest = Math.min(...times)
  const newest = Math.max(...times)
  return { oldest, newest, isMixed: newest - oldest > SAME_REFRESH_MS }
})

const includedTypeLabels = computed(() =>
  TRANSACTION_TYPES.filter((type) => enabledTypes.value[type.value])
    .map((type) => type.filterLabel)
    .join(', '),
)

function formatValue(amount) {
  return units.value === 'points' ? formatPoints(amount, pricePerPoint.value) : formatWholeDollars(amount)
}

/** Blank under half a dollar, so a month with nothing in it reads as empty. */
function formatCell(amount) {
  return hasAmount(amount) ? formatValue(amount) : ''
}

const { exportOptions, creatingSheet, sheetUrl } = useMonthlySummaryExport({
  title: 'Revenue by Client',
  labelField: 'client',
  labelHeader: 'Client',
  rows,
  columnKeys,
  columnTotals: computed(() => totals.value.columnTotals),
  grandTotal: computed(() => totals.value.grandTotal),
  units,
  pricePerPoint,
  startMonth: computed(() => period.value?.start),
  endMonth: computed(() => period.value?.end),
  ranked: true,
})

// Status lines above the table move it, so its height follows them.
watch(
  [loading, () => failedKeys.value.length, sheetUrl, partialYears, invoiceDates, invoiceDatesFailed],
  () => table.value?.measure(),
  { flush: 'post' },
)

watch(groupBy, saveToUrl)
watch(columnKeys, (keys) => {
  if (isColumnKey(sortBy.value) && !keys.includes(sortBy.value)) {
    sortBy.value = 'amount'
    sortDirection.value = 'desc'
  }
})
watch(monthKeys, () => loadPeriod(), { immediate: true })
onMounted(preloadGoogleSheets)
</script>
