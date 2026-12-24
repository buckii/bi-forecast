<template>
  <AppLayout>
    <div class="space-y-6">
      <div class="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 class="text-2xl font-bold text-gray-900 dark:text-gray-100">Revenue Plan</h1>
          <p class="text-sm text-gray-500 dark:text-gray-400">
            Each client's best guess for the year: what QuickBooks and Pipedrive show, plus revenue you expect that
            isn't in either yet.
          </p>
        </div>
        <SegmentedToggle
          :model-value="String(year)"
          label="Year"
          :options="yearOptions"
          @update:model-value="setYear"
        />
      </div>

      <p v-if="errorMessage" role="alert" class="text-sm text-red-600 dark:text-red-400">
        Could not load the plan: {{ errorMessage }}.
        <button type="button" class="underline" @click="load">Try again</button>
      </p>

      <div v-if="loading && !plan" role="status" aria-busy="true" class="space-y-6">
        <span class="sr-only">Loading the revenue plan…</span>
        <div class="card grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div v-for="tile in 4" :key="tile" class="space-y-2">
            <SkeletonBar class="w-20" />
            <SkeletonBar class="w-28" />
          </div>
        </div>
        <div class="card space-y-4">
          <div v-for="row in 8" :key="row" class="flex justify-between gap-4">
            <SkeletonBar class="w-48" />
            <SkeletonBar class="w-24" />
          </div>
        </div>
      </div>

      <template v-else-if="plan">
        <section class="card space-y-4" aria-labelledby="plan-summary">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <h2 id="plan-summary" class="text-lg font-semibold text-gray-900 dark:text-gray-100">{{ year }} plan</h2>
            <button v-if="isAdmin" type="button" class="btn-secondary text-sm" @click="goalTrayOpen = true">
              Edit goals
            </button>
          </div>
          <dl class="grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm">
            <div>
              <dt class="text-gray-500 dark:text-gray-400">Plan</dt>
              <dd class="text-xl font-semibold tabular-nums text-gray-900 dark:text-gray-100">
                {{ formatWholeDollars(totals.total) }}
              </dd>
              <dd class="text-xs text-gray-500 dark:text-gray-400">
                {{ formatWholeDollars(totals.unidentified) }} unidentified
              </dd>
            </div>
            <div>
              <dt class="text-gray-500 dark:text-gray-400">Goal</dt>
              <dd class="text-xl font-semibold tabular-nums text-gray-900 dark:text-gray-100">
                {{ plan.goal?.revenue ? formatWholeDollars(plan.goal.revenue) : 'Not set' }}
              </dd>
              <dd v-if="plan.goal?.revenue" class="text-xs" :class="gapClass">{{ goalGap }}</dd>
            </div>
            <div>
              <dt class="text-gray-500 dark:text-gray-400">{{ year - 1 }}</dt>
              <dd class="text-xl font-semibold tabular-nums text-gray-900 dark:text-gray-100">
                {{ formatWholeDollars(totals.priorYear) }}
              </dd>
            </div>
            <div>
              <dt class="text-gray-500 dark:text-gray-400">Invoiced so far</dt>
              <dd class="text-xl font-semibold tabular-nums text-gray-900 dark:text-gray-100">
                {{ formatWholeDollars(totals.actualToDate) }}
              </dd>
              <dd v-if="snapshotTotals" class="text-xs text-gray-500 dark:text-gray-400">
                {{ snapshot.name }}: {{ formatWholeDollars(snapshotTotals.total) }}
              </dd>
            </div>
          </dl>
        </section>

        <section class="card space-y-4" aria-labelledby="plan-clients">
          <h2 id="plan-clients" class="text-lg font-semibold text-gray-900 dark:text-gray-100">Clients</h2>
          <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 items-end">
            <ComboBox v-model="ownerFilter" :options="ownerOptions" label="Owner" placeholder="All owners" />
            <ComboBox v-model="compareId" :options="snapshotOptions" label="Compare with" placeholder="No snapshot" />
            <div v-if="isAdmin" class="flex flex-wrap gap-2">
              <button type="button" class="btn-secondary" @click="snapshotTrayOpen = true">Save snapshot</button>
              <button
                v-if="snapshot && !snapshot.isBudget && compareIsBudgetable"
                type="button"
                class="btn-secondary"
                @click="setBudget"
              >
                Make this the budget
              </button>
            </div>
          </div>
          <p class="text-sm text-gray-500 dark:text-gray-400">{{ shownLine }}</p>
          <PlanClientsTable :rows="shownClients" :comparison="comparison" :users-by-id="usersById" @open="openClient" />
          <p class="text-xs text-gray-500 dark:text-gray-400">
            Identified is what QuickBooks has scheduled plus won and weighted deals in Pipedrive. Unidentified is work
            you expect that isn't in either yet. Status compares each client's plan with the snapshot: Watch at 10%
            short, Behind at 25%.
          </p>
        </section>

        <NewBusinessCard
          :entries="plan.entries"
          :pods="plan.pods"
          :users-by-id="usersById"
          @add="addEstimate(null)"
          @open="openEstimate"
        />
      </template>
    </div>

    <PlanClientTray
      v-if="plan"
      :row="openedClient"
      :entries="openedClientEntries"
      :year="year"
      :pods="plan.pods"
      :users="plan.users"
      :users-by-id="usersById"
      :is-admin="isAdmin"
      :can-edit="canEditClient(authStore.user, openedClient)"
      :on-save="saveClient"
      @close="closeClient"
      @add-estimate="addEstimate"
      @open-estimate="openEstimate"
    />
    <EstimateTray
      v-if="plan && estimateTray"
      :open="true"
      :entry="estimateTray.entry"
      :client="estimateTray.client"
      :year="year"
      :pods="plan.pods"
      :products="products"
      :users="plan.users"
      :current-user-id="String(authStore.user?.id || '')"
      :can-edit="estimateTray.canEdit"
      :on-save="saveEstimate"
      :on-delete="deleteEstimate"
      @close="estimateTray = null"
    />
    <PlanSnapshotTray :open="snapshotTrayOpen" :year="year" :on-save="saveSnapshot" @close="snapshotTrayOpen = false" />
    <PlanGoalTray
      v-if="plan"
      :open="goalTrayOpen"
      :year="year"
      :goal="plan.goal"
      :on-save="saveGoal"
      @close="goalTrayOpen = false"
    />
  </AppLayout>
</template>

<script setup>
import { computed, nextTick, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppLayout from '../components/AppLayout.vue'
import ComboBox from '../components/ComboBox.vue'
import EstimateTray from '../components/EstimateTray.vue'
import NewBusinessCard from '../components/NewBusinessCard.vue'
import PlanClientsTable from '../components/PlanClientsTable.vue'
import PlanClientTray from '../components/PlanClientTray.vue'
import PlanGoalTray from '../components/PlanGoalTray.vue'
import PlanSnapshotTray from '../components/PlanSnapshotTray.vue'
import SegmentedToggle from '../components/SegmentedToggle.vue'
import SkeletonBar from '../components/SkeletonBar.vue'
import { useRevenuePlan } from '../composables/useRevenuePlan.js'
import { useToast } from '../composables/useToast.js'
import { formatWholeDollars } from '../lib/format.js'
import { canEditClient, canEditEntry } from '../lib/revenue-plan.js'
import { useAuthStore } from '../stores/auth'

const authStore = useAuthStore()
const route = useRoute()
const router = useRouter()
const toast = useToast()

const today = new Date()
// From December the plan being made is next year's.
const defaultYear = today.getMonth() === 11 ? today.getFullYear() + 1 : today.getFullYear()
const yearOptions = [today.getFullYear() - 1, today.getFullYear(), today.getFullYear() + 1].map((option) => ({
  value: String(option),
  label: String(option),
}))

const year = computed(() => Number(route.query.year) || defaultYear)
const setQuery = (changes) => router.replace({ query: { ...route.query, ...changes } })
const setYear = (value) => setQuery({ year: value, compare: undefined, client: undefined })

const {
  plan,
  loading,
  errorMessage,
  snapshot,
  snapshotId,
  clients,
  totals,
  comparison,
  snapshotTotals,
  load,
  ...actions
} = useRevenuePlan(
  year,
  computed(() => route.query.compare),
)

// The budget is compared by default; 'none' turns comparing off.
const compareId = computed({
  get: () => snapshotId.value,
  set: (value) => setQuery({ compare: value || 'none' }),
})

const isAdmin = computed(() => authStore.user?.role === 'admin')
const usersById = computed(() => new Map((plan.value?.users || []).map((user) => [user.id, user])))

const ownerFilter = computed({
  get: () => route.query.owner || null,
  set: (value) => setQuery({ owner: value || undefined }),
})
const ownerOptions = computed(() => {
  const me = String(authStore.user?.id || '')
  const users = plan.value?.users || []
  return [
    ...users.filter((user) => user.id === me).map((user) => ({ value: user.id, label: `Me (${user.name})` })),
    ...users.filter((user) => user.id !== me).map((user) => ({ value: user.id, label: user.name })),
    { value: 'none', label: 'No owner' },
  ]
})
const shownClients = computed(() => {
  const owner = ownerFilter.value
  if (!owner) return clients.value
  return clients.value.filter((row) =>
    owner === 'none' ? !row.ownerId : row.ownerId === owner || row.projectLeadId === owner,
  )
})
const shownLine = computed(() => {
  const count = shownClients.value.length
  const total = shownClients.value.reduce((sum, row) => sum + row.total, 0)
  return `${count} ${count === 1 ? 'client' : 'clients'}, ${formatWholeDollars(total)} planned`
})

const snapshotOptions = computed(() =>
  (plan.value?.snapshots || []).map((summary) => ({
    value: summary.id,
    label: `${summary.name}${summary.isBudget ? ' (budget)' : ''}`,
  })),
)
const compareIsBudgetable = computed(() => snapshot.value?.year === year.value)

const goalGap = computed(() => {
  const gap = totals.value.total - plan.value.goal.revenue
  return gap >= 0 ? `${formatWholeDollars(gap)} over goal` : `${formatWholeDollars(-gap)} short of goal`
})
const gapClass = computed(() =>
  totals.value.total >= plan.value.goal.revenue
    ? 'text-green-700 dark:text-green-400'
    : 'text-red-700 dark:text-red-400',
)

const openedClient = computed(() => clients.value.find((row) => row.client === route.query.client) || null)
const openedClientEntries = computed(() =>
  (plan.value?.entries || []).filter((entry) => entry.client && entry.client === route.query.client),
)
const products = computed(() =>
  [...new Set((plan.value?.entries || []).map((entry) => entry.product).filter(Boolean))].sort(),
)

function openClient(name) {
  router.push({ query: { ...route.query, client: name } })
}

async function closeClient() {
  const name = route.query.client
  await router.push({ query: { ...route.query, client: undefined } })
  await nextTick()
  document.querySelector(`[data-client="${CSS.escape(name)}"]`)?.focus()
}

const estimateTray = ref(null)
const rowFor = (client) => clients.value.find((row) => row.client === client)

function addEstimate(client) {
  estimateTray.value = { entry: null, client, canEdit: true }
}

function openEstimate(entry) {
  estimateTray.value = {
    entry,
    client: entry.client,
    canEdit: canEditEntry(authStore.user, entry, rowFor(entry.client)),
  }
}

async function saveClient(client, fields) {
  await actions.saveClient(client, fields)
  toast.success(`Saved ${client}'s team and notes.`)
}

async function saveEstimate(fields) {
  await actions.saveEntry(fields)
  toast.success('Estimate saved.')
}

async function deleteEstimate(id) {
  await actions.deleteEntry(id)
  toast.success('Estimate removed.')
}

const snapshotTrayOpen = ref(false)
const goalTrayOpen = ref(false)

async function saveSnapshot(name) {
  const saved = await actions.createSnapshot(name)
  compareId.value = saved.id
  toast.success(`Saved the plan as "${saved.name}".`)
}

async function setBudget() {
  try {
    await actions.makeBudget(snapshot.value.id)
    snapshot.value.isBudget = true
    toast.success(`"${snapshot.value.name}" is now the ${year.value} budget.`)
  } catch (err) {
    toast.error(err.message)
  }
}

async function saveGoal(goal) {
  await actions.saveGoal(goal)
  toast.success(`Saved the ${year.value} goals.`)
}
</script>
