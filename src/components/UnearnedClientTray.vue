<template>
  <div v-if="client" class="fixed inset-0 z-50 flex justify-end bg-black/40 print:hidden" @click.self="emit('close')">
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="unearned-client-title"
      class="h-full w-full sm:max-w-2xl bg-white dark:bg-gray-800 shadow-xl flex flex-col"
      @keydown.esc="emit('close')"
    >
      <div class="flex items-start justify-between gap-4 px-4 pt-4 pb-3 sm:px-6 sm:pt-6 shrink-0">
        <div class="min-w-0">
          <h2 id="unearned-client-title" class="text-lg font-semibold text-gray-900 dark:text-gray-100">
            {{ client.client }}
          </h2>
          <p class="text-sm" :class="client.isResolved ? 'text-gray-500 dark:text-gray-400' : netClass">
            {{ verdict }}
          </p>
        </div>
        <button
          ref="closeButton"
          class="p-2 -m-1 shrink-0 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
          aria-label="Close"
          @click="emit('close')"
        >
          <XMarkIcon class="w-6 h-6" aria-hidden="true" />
        </button>
      </div>

      <p
        v-if="client.unmatchedCount"
        class="mx-4 sm:mx-6 mb-3 text-xs text-gray-600 dark:text-gray-300 flex items-start gap-1.5"
      >
        <ExclamationTriangleIcon class="w-4 h-4 shrink-0 text-amber-500" aria-hidden="true" />
        Entries marked in amber have nothing that offsets them. The total is exact; which entries are marked is a best
        guess.
      </p>

      <div class="flex-1 min-h-0 overflow-y-auto px-4 pb-4 sm:px-6 sm:pb-6">
        <table class="w-full text-sm">
          <thead>
            <tr class="border-b border-gray-200 dark:border-gray-600">
              <th scope="col" class="py-2 pl-3 pr-3 text-left font-semibold text-gray-700 dark:text-gray-300">Entry</th>
              <th scope="col" class="py-2 text-right font-semibold text-gray-700 dark:text-gray-300 whitespace-nowrap">
                Deferred (+) / Released (−)
              </th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="(line, index) in client.lines"
              :key="`${line.txnId}-${index}`"
              class="border-b border-gray-100 dark:border-gray-700"
            >
              <td
                class="py-2 pl-2 pr-3 align-top border-l-4"
                :class="line.isMatched ? 'border-transparent' : 'border-amber-500'"
              >
                <a
                  :href="journalEntryUrl(line.txnId)"
                  target="_blank"
                  rel="noopener"
                  class="text-gray-900 dark:text-gray-100 hover:text-primary-600 hover:underline break-words"
                >
                  <ExclamationTriangleIcon
                    v-if="!line.isMatched"
                    class="inline w-4 h-4 -mt-0.5 mr-1 text-amber-500"
                    aria-label="Nothing offsets this entry"
                  />{{ line.description || 'No description' }}
                </a>
                <div class="text-xs text-gray-500 dark:text-gray-400">
                  {{ formatDate(line.date) }}<template v-if="line.isFuture"> · scheduled</template
                  ><template v-if="line.subAccountName"> · {{ line.subAccountName }}</template>
                </div>
              </td>
              <td
                class="py-2 text-right align-top tabular-nums whitespace-nowrap"
                :class="line.amount < 0 ? 'text-gray-700 dark:text-gray-300' : 'text-gray-900 dark:text-gray-100'"
              >
                {{ signedAmount(line.amount) }}
              </td>
            </tr>
          </tbody>
          <tfoot>
            <tr>
              <th scope="row" class="pt-3 pl-3 pr-3 text-left font-semibold text-gray-900 dark:text-gray-100">
                Left over
              </th>
              <td class="pt-3 text-right font-semibold tabular-nums whitespace-nowrap" :class="netClass">
                {{ signedAmount(client.net) }}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import { ExclamationTriangleIcon, XMarkIcon } from '@heroicons/vue/24/outline'
import { formatCurrencyCents, formatDate } from '../lib/format.js'
import { leftoverLabel, netAmountClass, signedAmount } from '../lib/unearned-revenue.js'

const props = defineProps({
  client: { type: Object, default: null },
})

const emit = defineEmits(['close'])

const closeButton = ref(null)

const netClass = computed(() => netAmountClass(props.client?.net))
const verdict = computed(() => {
  const { net, lineCount } = props.client
  const entries = `${lineCount} ${lineCount === 1 ? 'entry' : 'entries'}`
  return net === 0
    ? `${entries}, netting to ${formatCurrencyCents(0)}`
    : `${entries}, ${formatCurrencyCents(Math.abs(net))} ${leftoverLabel(net)}`
})

function journalEntryUrl(txnId) {
  return `https://app.qbo.intuit.com/app/journal?txnId=${encodeURIComponent(txnId)}`
}

watch(
  () => props.client,
  async (client) => {
    if (!client) return
    await nextTick()
    closeButton.value?.focus()
  },
  { immediate: true },
)
</script>
