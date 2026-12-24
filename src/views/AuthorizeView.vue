<script setup>
import { onMounted, ref } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import api, { apiErrorMessage } from '../services/api'
import SkeletonBar from '../components/SkeletonBar.vue'

const route = useRoute()
const preview = ref(null)
const loadError = ref('')
const decideError = ref('')
const deciding = ref(false)

async function decide(approve) {
  deciding.value = true
  decideError.value = ''
  try {
    const { redirect } = await api.post('/oauth-authorize', { params: route.query, approve })
    window.location.assign(redirect)
  } catch (error) {
    decideError.value = apiErrorMessage(error)
    deciding.value = false
  }
}

onMounted(async () => {
  try {
    preview.value = await api.get('/oauth-authorize', { params: route.query })
  } catch (error) {
    loadError.value = apiErrorMessage(error)
  }
})
</script>

<template>
  <main class="min-h-screen flex justify-center bg-gray-50 dark:bg-gray-900 py-8 sm:py-16 px-4">
    <div class="max-w-lg w-full space-y-6">
      <p class="text-center text-2xl font-bold text-primary-600">BI Forecast</p>

      <section class="card space-y-4 break-words" aria-live="polite">
        <template v-if="preview">
          <h1 class="text-xl font-bold text-gray-900 dark:text-gray-100">
            Let {{ preview.clientName }} read {{ preview.companyName }}'s revenue?
          </h1>
          <p class="text-sm text-gray-600 dark:text-gray-400">
            It says it is <strong class="text-gray-900 dark:text-gray-100">{{ preview.clientName }}</strong> and will
            send you back to <strong class="text-gray-900 dark:text-gray-100">{{ preview.returnsTo }}</strong
            >. Anyone can pick a name, so check that address is the tool you just came from.
          </p>
          <div>
            <h2 class="text-sm font-medium text-gray-700 dark:text-gray-300">It can read</h2>
            <ul class="mt-1 list-disc pl-5 text-sm text-gray-900 dark:text-gray-100 space-y-1">
              <li>
                Revenue by client, month by month, and the transactions behind it: invoices, journal entries, charges,
                and Pipedrive deals, with their descriptions
              </li>
              <li>Revenue by year, by client and by type</li>
              <li>Client aliases: the other spellings that count as each client</li>
            </ul>
          </div>
          <div v-if="preview.canEdit">
            <h2 class="text-sm font-medium text-gray-700 dark:text-gray-300">Because you're an admin, it can change</h2>
            <ul class="mt-1 list-disc pl-5 text-sm text-gray-900 dark:text-gray-100">
              <li>Client aliases, for everyone in {{ preview.companyName }}</li>
            </ul>
          </div>
          <div>
            <h2 class="text-sm font-medium text-gray-700 dark:text-gray-300">It can't</h2>
            <ul class="mt-1 list-disc pl-5 text-sm text-gray-900 dark:text-gray-100">
              <li>
                Change {{ preview.canEdit ? 'anything else' : 'anything' }} here, or anything in QuickBooks or Pipedrive
              </li>
            </ul>
          </div>
          <p
            class="text-sm p-3 rounded-md bg-yellow-50 border border-yellow-200 text-yellow-800 dark:bg-yellow-900/30 dark:border-yellow-800 dark:text-yellow-200"
          >
            What it reads leaves BI Forecast and is handled under {{ preview.clientName }}'s terms. You can disconnect
            it any time in Settings.
          </p>
          <p v-if="decideError" class="text-sm text-red-600 dark:text-red-400" role="alert">{{ decideError }}</p>
          <div class="flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
            <button type="button" class="btn-secondary min-h-[44px]" :disabled="deciding" @click="decide(false)">
              Don't allow
            </button>
            <button type="button" class="btn-primary min-h-[44px]" :disabled="deciding" @click="decide(true)">
              {{ deciding ? 'Connecting…' : preview.canEdit ? 'Allow' : 'Allow reading' }}
            </button>
          </div>
        </template>

        <template v-else-if="loadError">
          <h1 class="text-xl font-bold text-gray-900 dark:text-gray-100">This tool can't be connected</h1>
          <p class="text-sm text-gray-600 dark:text-gray-400" role="alert">{{ loadError }}</p>
          <RouterLink to="/" class="btn-secondary inline-flex items-center min-h-[44px]"
            >Go to the dashboard</RouterLink
          >
        </template>

        <div v-else class="space-y-4" role="status" aria-busy="true">
          <h1 class="sr-only">Connect an AI tool</h1>
          <span class="sr-only">Checking the request…</span>
          <SkeletonBar class="w-3/4 !h-6" />
          <SkeletonBar class="w-full" />
          <SkeletonBar class="w-5/6" />
          <SkeletonBar class="w-2/3" />
          <div class="flex justify-end gap-3">
            <SkeletonBar class="w-28 !h-11" />
            <SkeletonBar class="w-28 !h-11" />
          </div>
        </div>
      </section>
    </div>
  </main>
</template>
