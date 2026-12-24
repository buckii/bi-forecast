<template>
  <section class="card space-y-4" aria-labelledby="new-business-heading">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 id="new-business-heading" class="text-lg font-semibold text-gray-900 dark:text-gray-100">New business</h2>
        <p class="text-sm text-gray-500 dark:text-gray-400">
          Each pod's estimate for clients not in QuickBooks or Pipedrive yet, split by product where it helps.
        </p>
      </div>
      <button type="button" class="btn-secondary" @click="emit('add')">Add new business</button>
    </div>

    <p v-if="!groups.length" class="text-sm text-gray-500 dark:text-gray-400">No new business estimated yet.</p>

    <div v-for="group in groups" :key="group.pod" class="border-t border-gray-100 dark:border-gray-700 pt-3">
      <div class="flex justify-between gap-4 font-medium text-gray-900 dark:text-gray-100">
        <h3>{{ group.pod }}</h3>
        <span class="tabular-nums">{{ formatWholeDollars(group.total) }}</span>
      </div>
      <div v-for="product in group.products" :key="product.product ?? ''" class="mt-2">
        <div
          v-if="product.product"
          class="flex justify-between gap-4 pl-3 text-sm font-medium text-gray-700 dark:text-gray-300"
        >
          <h4>{{ product.product }}</h4>
          <span class="tabular-nums">{{ formatWholeDollars(product.total) }}</span>
        </div>
        <ul>
          <li v-for="entry in product.entries" :key="entry.id">
            <button
              type="button"
              class="w-full min-h-[44px] flex justify-between gap-4 pl-6 py-1 text-left text-sm text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-700/50"
              :data-entry="entry.id"
              @click="emit('open', entry)"
            >
              <span class="min-w-0 truncate">{{ entryLine(entry) }}</span>
              <span class="shrink-0 tabular-nums">{{ formatWholeDollars(entry.amount) }}</span>
            </button>
          </li>
        </ul>
      </div>
    </div>
  </section>
</template>

<script setup>
import { computed } from 'vue'
import { formatMonth, formatWholeDollars } from '../lib/format.js'
import { newBusinessByPod } from '../lib/revenue-plan.js'

const props = defineProps({
  entries: { type: Array, required: true },
  pods: { type: Array, required: true },
  usersById: { type: Map, required: true },
})

const emit = defineEmits(['add', 'open'])

const groups = computed(() => newBusinessByPod(props.entries, props.pods))

function entryLine(entry) {
  const owner = props.usersById.get(entry.ownerId)?.name
  return [entry.description || 'Estimate', entry.month ? formatMonth(entry.month) : 'No month', owner]
    .filter(Boolean)
    .join(' · ')
}
</script>
