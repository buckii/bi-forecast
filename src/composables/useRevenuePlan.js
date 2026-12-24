import { computed, ref, watch } from 'vue'
import { requestJson } from '../lib/api-fetch.js'
import { compareClients, droppedClients, planTotals } from '../lib/revenue-plan.js'
import { useAuthStore } from '../stores/auth'

const currentMonthKey = () => {
  const today = new Date()
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`
}

/**
 * The working plan for `year`, the snapshot it is compared with, and every way to change them. `compareQuery`
 * names the snapshot to compare with: an id, 'none', or nothing for the year's budget.
 */
export function useRevenuePlan(year, compareQuery) {
  const authStore = useAuthStore()
  const plan = ref(null)
  const loading = ref(false)
  const errorMessage = ref('')
  const snapshot = ref(null)

  const request = (endpoint, options = {}) => requestJson(endpoint, { token: authStore.token, ...options })

  async function load() {
    loading.value = true
    errorMessage.value = ''
    try {
      plan.value = await request(`revenue-plan?year=${year.value}`, { fallbackError: 'Failed to load the plan' })
    } catch (err) {
      console.error('Error loading the revenue plan:', err)
      errorMessage.value = err.message
    } finally {
      loading.value = false
    }
  }

  async function loadSnapshot(id) {
    snapshot.value = null
    if (!id) return
    try {
      ;({ snapshot: snapshot.value } = await request(`plan-snapshots?id=${encodeURIComponent(id)}`))
    } catch (err) {
      errorMessage.value = err.message
    }
  }

  const budgetId = computed(() => plan.value?.snapshots.find((summary) => summary.isBudget)?.id || null)
  const snapshotId = computed(() => (compareQuery.value === 'none' ? null : compareQuery.value || budgetId.value))

  watch(year, load, { immediate: true })
  watch(snapshotId, loadSnapshot, { immediate: true })

  const clients = computed(() => {
    if (!plan.value) return []
    return snapshot.value
      ? [...plan.value.clients, ...droppedClients(plan.value.clients, snapshot.value.clients)]
      : plan.value.clients
  })
  const totals = computed(() => plan.value && planTotals(plan.value.clients, plan.value.entries))
  const comparison = computed(
    () => snapshot.value && compareClients(plan.value?.clients || [], snapshot.value.clients, currentMonthKey()),
  )
  const snapshotTotals = computed(() => snapshot.value && planTotals(snapshot.value.clients, snapshot.value.entries))

  async function saveClient(client, fields) {
    const saved = await request('revenue-plan-client', {
      method: 'POST',
      body: { year: year.value, client, ...fields },
    })
    const row = plan.value.clients.find((candidate) => candidate.client === client)
    if (row) Object.assign(row, saved)
    return saved
  }

  async function saveEntry(fields) {
    await request('unidentified-revenue-save', { method: 'POST', body: { year: year.value, ...fields } })
    await load()
  }

  async function deleteEntry(id) {
    await request('unidentified-revenue-delete', { method: 'POST', body: { id } })
    await load()
  }

  async function createSnapshot(name) {
    const { snapshot: saved } = await request('plan-snapshots', { method: 'POST', body: { year: year.value, name } })
    plan.value.snapshots = [saved, ...plan.value.snapshots]
    return saved
  }

  async function makeBudget(id) {
    await request('plan-snapshot-budget', { method: 'POST', body: { id } })
    plan.value.snapshots = plan.value.snapshots.map((summary) => ({ ...summary, isBudget: summary.id === id }))
  }

  async function saveGoal(goal) {
    const { goal: saved } = await request('revenue-plan-goal', { method: 'POST', body: { year: year.value, ...goal } })
    plan.value.goal = saved
  }

  return {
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
    saveClient,
    saveEntry,
    deleteEntry,
    createSnapshot,
    makeBudget,
    saveGoal,
  }
}
