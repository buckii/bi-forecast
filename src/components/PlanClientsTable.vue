<template>
  <div class="overflow-x-auto" data-scrolls="x">
    <table class="min-w-full text-sm tabular-nums">
      <thead>
        <tr class="border-b border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300">
          <th
            v-for="column in columns"
            :key="column.field"
            scope="col"
            class="py-2 px-2 font-medium whitespace-nowrap"
            :class="[column.numeric ? 'text-right' : 'text-left', { 'hidden md:table-cell': column.wide }]"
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
        <tr
          v-for="row in sorted"
          :key="row.client"
          class="border-t border-gray-100 dark:border-gray-700/60 hover:bg-gray-50 dark:hover:bg-gray-700/50"
        >
          <td class="py-2 px-2 min-w-[12rem]">
            <button
              type="button"
              class="text-left font-medium text-gray-900 dark:text-gray-100 hover:text-primary-600 hover:underline"
              :data-client="row.client"
              @click="emit('open', row.client)"
            >
              {{ row.client }}
            </button>
            <div class="text-xs text-gray-500 dark:text-gray-400">{{ subLine(row) }}</div>
          </td>
          <td class="hidden md:table-cell py-2 px-2 text-right text-gray-700 dark:text-gray-300">
            {{ formatCell(row.priorYear) }}
          </td>
          <td class="hidden md:table-cell py-2 px-2 text-right text-gray-700 dark:text-gray-300">
            {{ formatCell(row.identified) }}
          </td>
          <td class="hidden md:table-cell py-2 px-2 text-right text-gray-700 dark:text-gray-300">
            {{ formatCell(row.unidentified) }}
          </td>
          <td class="py-2 px-2 text-right font-medium text-gray-900 dark:text-gray-100">{{ formatCell(row.total) }}</td>
          <template v-if="comparison">
            <td class="hidden md:table-cell py-2 px-2 text-right text-gray-700 dark:text-gray-300">
              {{ formatCell(compared(row).snapshotTotal) }}
            </td>
            <td class="py-2 px-2 text-right" :class="changeClass(compared(row).change)">
              {{ formatChange(compared(row).change) }}
            </td>
            <td class="py-2 px-2">
              <span
                v-if="compared(row).status && compared(row).status !== 'onTrack'"
                class="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium"
                :class="STATUS_CLASSES[compared(row).status]"
              >
                <ExclamationTriangleIcon v-if="compared(row).status !== 'new'" class="w-3.5 h-3.5" aria-hidden="true" />
                {{ STATUS_LABELS[compared(row).status] }}
              </span>
            </td>
          </template>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { ExclamationTriangleIcon } from '@heroicons/vue/24/outline'
import { useTableSort } from '../composables/useTableSort.js'
import { formatWholeDollars } from '../lib/format.js'
import { STATUS_LABELS } from '../lib/revenue-plan.js'

const props = defineProps({
  rows: { type: Array, required: true },
  // Map of client name to { snapshotTotal, change, status }, or null when nothing is compared.
  comparison: { type: Map, default: null },
  usersById: { type: Map, required: true },
})

const emit = defineEmits(['open'])

const STATUS_CLASSES = {
  watch: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200',
  behind: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-200',
  new: 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-200',
}
const STATUS_ORDER = { behind: 0, watch: 1, new: 2, onTrack: 3 }

const { sortBy, sortDirection, toggleSort } = useTableSort('total')

const columns = computed(() => [
  { field: 'client', label: 'Client' },
  { field: 'priorYear', label: 'Last year', numeric: true, wide: true },
  { field: 'identified', label: 'Identified', numeric: true, wide: true },
  { field: 'unidentified', label: 'Unidentified', numeric: true, wide: true },
  { field: 'total', label: 'Plan', numeric: true },
  ...(props.comparison
    ? [
        { field: 'snapshotTotal', label: 'Snapshot', numeric: true, wide: true },
        { field: 'change', label: 'Change', numeric: true },
        { field: 'status', label: 'Status' },
      ]
    : []),
])

const NO_COMPARISON = { snapshotTotal: 0, change: 0, status: null }
const compared = (row) => props.comparison?.get(row.client) || NO_COMPARISON

function sortValue(row, field) {
  if (field === 'client') return row.client.toLowerCase()
  if (field === 'status') return STATUS_ORDER[compared(row).status] ?? 4
  if (field in NO_COMPARISON) return compared(row)[field]
  return row[field] || 0
}

const sorted = computed(() => {
  const direction = sortDirection.value === 'asc' ? 1 : -1
  return [...props.rows].sort((first, second) => {
    const left = sortValue(first, sortBy.value)
    const right = sortValue(second, sortBy.value)
    return (left < right ? -1 : left > right ? 1 : 0) * direction
  })
})

function subLine(row) {
  const owner = props.usersById.get(row.ownerId)?.name
  return [owner || 'No owner', row.pod].filter(Boolean).join(' · ')
}

/** Blank under half a dollar, so an empty cell reads as nothing planned. */
const formatCell = (amount) => (Math.abs(amount || 0) < 0.5 ? '' : formatWholeDollars(amount))

const formatChange = (amount) => {
  if (Math.abs(amount || 0) < 0.5) return ''
  return `${amount > 0 ? '+' : '−'}${formatWholeDollars(Math.abs(amount))}`
}

const changeClass = (amount) =>
  amount < -0.5 ? 'text-red-700 dark:text-red-400' : amount > 0.5 ? 'text-green-700 dark:text-green-400' : ''
</script>
