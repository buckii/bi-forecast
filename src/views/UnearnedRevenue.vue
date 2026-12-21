<template>
  <AppLayout>
    <div class="space-y-6">
      <div class="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 class="text-2xl font-bold text-gray-900 dark:text-gray-100">Unearned Revenue</h1>
          <p class="text-sm text-gray-500 dark:text-gray-400">
            Every deferral and release in QuickBooks, scheduled ones included, netted per client.
          </p>
        </div>
        <button class="btn-secondary print:hidden" :disabled="loading" @click="load">Refresh</button>
      </div>

      <p v-if="errorMessage" role="alert" class="text-sm text-red-600 dark:text-red-400">
        Could not load unearned revenue: {{ errorMessage }}. Refresh to retry.
      </p>

      <div v-if="loading" role="status" aria-busy="true" class="space-y-6">
        <span class="sr-only">Loading unearned revenue…</span>
        <div class="card space-y-3">
          <SkeletonBar class="w-64" />
          <SkeletonBar class="w-48" />
        </div>
        <div class="card space-y-4">
          <div v-for="row in 6" :key="row" class="flex justify-between gap-4">
            <SkeletonBar class="w-40" />
            <SkeletonBar class="w-24" />
          </div>
        </div>
      </div>

      <template v-else-if="ledger">
        <p v-if="!ledger.summary" class="card text-gray-500 dark:text-gray-400">
          QuickBooks has no unearned or deferred revenue account.
        </p>

        <template v-else>
          <section class="card" aria-labelledby="unearned-status">
            <div class="flex items-start gap-3">
              <CheckCircleIcon v-if="summary.isResolved" class="w-7 h-7 shrink-0 text-green-600" aria-hidden="true" />
              <ExclamationTriangleIcon v-else class="w-7 h-7 shrink-0 text-red-600" aria-hidden="true" />
              <div class="min-w-0">
                <h2 id="unearned-status" class="text-lg font-semibold text-gray-900 dark:text-gray-100">
                  {{ statusHeading }}
                </h2>
                <p class="text-sm text-gray-600 dark:text-gray-300">{{ statusDetail }}</p>
              </div>
            </div>

            <dl class="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
              <div>
                <dt class="text-gray-500 dark:text-gray-400">Held today</dt>
                <dd class="text-lg font-semibold tabular-nums text-gray-900 dark:text-gray-100">
                  {{ formatCurrencyCents(summary.heldToday) }}
                </dd>
              </div>
              <div>
                <dt class="text-gray-500 dark:text-gray-400">Scheduled to post</dt>
                <dd class="text-lg font-semibold tabular-nums text-gray-900 dark:text-gray-100">
                  {{ signedAmount(summary.scheduled) }}
                </dd>
              </div>
              <div>
                <dt class="text-gray-500 dark:text-gray-400">Left over after both</dt>
                <dd class="text-lg font-semibold tabular-nums" :class="netAmountClass(summary.net)">
                  {{ signedAmount(summary.net) }}
                </dd>
              </div>
            </dl>
            <p class="mt-3 text-xs text-gray-500 dark:text-gray-400">
              {{ summary.lineCount }} entries across {{ summary.clientCount }} clients, as of
              {{ formatDateTime(ledger.fetchedAt) }}.
            </p>
          </section>

          <section class="card space-y-4" aria-labelledby="unearned-clients">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <h2 id="unearned-clients" class="text-lg font-semibold text-gray-900 dark:text-gray-100">Clients</h2>
              <SegmentedToggle v-model="show" label="Show" :options="SHOW_OPTIONS" />
            </div>

            <p v-if="!visibleClients.length" class="text-sm text-gray-500 dark:text-gray-400">
              Every client nets to {{ formatCurrencyCents(0) }}.
            </p>

            <ul v-else class="divide-y divide-gray-200 dark:divide-gray-700">
              <li v-for="client in visibleClients" :key="client.client">
                <button
                  type="button"
                  class="w-full flex items-center justify-between gap-4 py-3 text-left hover:bg-gray-50 dark:hover:bg-gray-700/50"
                  :data-client="client.client"
                  @click="openClient(client.client)"
                >
                  <span class="min-w-0">
                    <span class="block font-medium text-gray-900 dark:text-gray-100 truncate">{{ client.client }}</span>
                    <span class="block text-xs text-gray-500 dark:text-gray-400">
                      {{ client.lineCount }} {{ client.lineCount === 1 ? 'entry' : 'entries' }} ·
                      {{ yearSpan(client) }}
                    </span>
                  </span>
                  <span class="shrink-0 text-right">
                    <span class="block font-semibold tabular-nums" :class="netAmountClass(client.net)">
                      {{ signedAmount(client.net) }}
                    </span>
                    <span v-if="!client.isResolved" class="block text-xs text-gray-500 dark:text-gray-400">
                      {{ leftoverLabel(client.net) }}
                    </span>
                  </span>
                </button>
              </li>
            </ul>
          </section>
        </template>
      </template>
    </div>

    <UnearnedClientTray :client="openedClient" @close="closeClient" />
  </AppLayout>
</template>

<script setup>
import { computed, nextTick, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { CheckCircleIcon, ExclamationTriangleIcon } from '@heroicons/vue/24/outline'
import AppLayout from '../components/AppLayout.vue'
import SegmentedToggle from '../components/SegmentedToggle.vue'
import SkeletonBar from '../components/SkeletonBar.vue'
import UnearnedClientTray from '../components/UnearnedClientTray.vue'
import { requestJson } from '../lib/api-fetch.js'
import { formatCurrencyCents, formatDateTime } from '../lib/format.js'
import { leftoverLabel, netAmountClass, signedAmount } from '../lib/unearned-revenue.js'
import { useAuthStore } from '../stores/auth'

const SHOW_OPTIONS = [
  { value: 'leftover', label: 'Left over' },
  { value: 'all', label: 'All clients' },
]

const authStore = useAuthStore()
const route = useRoute()
const router = useRouter()

const ledger = ref(null)
const loading = ref(false)
const errorMessage = ref('')
const show = ref('leftover')

const summary = computed(() => ledger.value?.summary)
const clients = computed(() => ledger.value?.clients || [])
const visibleClients = computed(() =>
  show.value === 'all' ? clients.value : clients.value.filter((client) => !client.isResolved),
)
const openedClient = computed(() => clients.value.find((client) => client.client === route.query.client) || null)

const statusHeading = computed(() =>
  summary.value.isResolved
    ? 'Everything nets to zero'
    : `${formatCurrencyCents(Math.abs(summary.value.net))} left over after every scheduled entry`,
)
const statusDetail = computed(() => {
  const { isResolved, clientCount, unresolvedCount, net } = summary.value
  if (isResolved) return `All ${clientCount} clients net to ${formatCurrencyCents(0)} once every scheduled entry posts.`
  const clientsLabel = `${unresolvedCount} ${unresolvedCount === 1 ? 'client does' : 'clients do'} not net to zero.`
  return net === 0 ? `${clientsLabel} Their leftovers cancel each other out in total.` : clientsLabel
})

function yearSpan(client) {
  const [first, last] = [client.firstDate.slice(0, 4), client.lastDate.slice(0, 4)]
  return first === last ? first : `${first} – ${last}`
}

function openClient(name) {
  router.push({ query: { ...route.query, client: name } })
}

async function closeClient() {
  const name = route.query.client
  const { client: _closed, ...query } = route.query
  await router.push({ query })
  await nextTick()
  document.querySelector(`[data-client="${CSS.escape(name)}"]`)?.focus()
}

async function load() {
  loading.value = true
  errorMessage.value = ''
  try {
    ledger.value = await requestJson('unearned-revenue', {
      token: authStore.token,
      fallbackError: 'Failed to load unearned revenue',
    })
  } catch (err) {
    console.error('Error loading unearned revenue:', err)
    errorMessage.value = err.message
  } finally {
    loading.value = false
  }
}

onMounted(load)
</script>
