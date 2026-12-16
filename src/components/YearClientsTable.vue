<template>
  <div class="overflow-x-auto" data-scrolls="x">
    <table class="min-w-full text-sm tabular-nums">
      <thead>
        <tr class="border-b border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300">
          <th
            v-for="column in columns"
            :key="column.field"
            scope="col"
            class="py-2 px-2 font-medium"
            :class="[column.numeric ? 'text-right' : 'text-left', { 'hidden sm:table-cell': column.category }]"
            :aria-sort="sortBy === column.field ? (sortDirection === 'asc' ? 'ascending' : 'descending') : 'none'"
          >
            <button type="button" class="min-h-[44px] hover:underline" @click="toggleSort(column.field)">
              {{ column.label }}
              <span v-if="sortBy === column.field" aria-hidden="true">{{ sortDirection === 'desc' ? '↓' : '↑' }}</span>
            </button>
          </th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="client in sorted" :key="client.client" class="border-t border-gray-100 dark:border-gray-700/60">
          <td class="py-2 px-2 text-gray-900 dark:text-gray-100">{{ client.client }}</td>
          <td class="py-2 px-2">
            <span
              class="inline-block rounded-full px-2 py-0.5 text-xs font-medium"
              :class="
                client.status === 'new'
                  ? 'bg-pink-100 text-pink-800 dark:bg-pink-900/40 dark:text-pink-200'
                  : 'bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-200'
              "
            >
              {{ STATUS_LABELS[client.status] }}
            </span>
          </td>
          <td class="py-2 px-2 text-right font-medium text-gray-900 dark:text-gray-100">
            {{ formatWholeDollars(client.total) }}
          </td>
          <td class="py-2 px-2 text-right text-gray-700 dark:text-gray-300">{{ formatCell(client.newRevenue) }}</td>
          <td
            v-for="category in categories"
            :key="category.value"
            class="hidden sm:table-cell py-2 px-2 text-right text-gray-700 dark:text-gray-300"
          >
            {{ formatCell(client.categories[category.value]) }}
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { useTableSort } from '../composables/useTableSort.js'
import { formatWholeDollars } from '../lib/format.js'
import { CLIENT_GROUPS } from '../lib/revenue-categories.js'

const props = defineProps({
  // Each client is { client, status, total, newRevenue, categories }.
  clients: { type: Array, required: true },
  categories: { type: Array, required: true },
})

const STATUS_LABELS = Object.fromEntries(CLIENT_GROUPS.map((group) => [group.value, group.badge]))

const { sortBy, sortDirection, toggleSort } = useTableSort('total')

const columns = computed(() => [
  { field: 'client', label: 'Client' },
  { field: 'status', label: 'Status' },
  { field: 'total', label: 'Total', numeric: true },
  { field: 'newRevenue', label: 'New revenue', numeric: true },
  ...props.categories.map((category) => ({
    field: category.value,
    label: category.label,
    numeric: true,
    category: true,
  })),
])

const sortValue = (client, field) => {
  if (field === 'client' || field === 'status') return client[field].toLowerCase()
  return client[field] ?? client.categories[field] ?? 0
}

const sorted = computed(() => {
  const direction = sortDirection.value === 'asc' ? 1 : -1
  return [...props.clients].sort((a, b) => {
    const left = sortValue(a, sortBy.value)
    const right = sortValue(b, sortBy.value)
    return (left < right ? -1 : left > right ? 1 : 0) * direction
  })
})

/** Blank under half a dollar, so a type the client did not buy reads as empty. */
function formatCell(amount) {
  return Math.abs(amount || 0) < 0.5 ? '' : formatWholeDollars(amount)
}
</script>
