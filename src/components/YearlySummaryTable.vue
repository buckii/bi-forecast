<template>
  <div class="overflow-x-auto" data-scrolls="x">
    <table class="min-w-full text-sm tabular-nums">
      <thead>
        <tr class="border-b border-gray-200 dark:border-gray-700">
          <th scope="col" :class="[LABEL_CELL, 'text-left']"><span class="sr-only">Measure</span></th>
          <th
            v-for="column in columns"
            :key="column.year"
            scope="col"
            class="px-3 py-2 text-right font-semibold text-gray-900 dark:text-gray-100 align-bottom min-w-[7rem]"
          >
            {{ column.year }}
            <span v-if="column.year >= currentYear" class="ml-1 text-xs font-normal text-gray-500 dark:text-gray-400">{{
              column.year === currentYear ? 'YTD' : 'so far'
            }}</span>
            <span v-if="column.loading" role="status" aria-busy="true" class="sr-only">Loading {{ column.year }}…</span>
            <span
              v-if="column.error"
              class="block text-xs font-normal text-red-600 dark:text-red-400 whitespace-normal"
            >
              Did not load: {{ column.error }}
            </span>
          </th>
        </tr>
      </thead>
      <tbody v-for="group in rowGroups" :key="group.heading">
        <tr>
          <th
            scope="colgroup"
            :class="[
              LABEL_CELL,
              'pt-4 text-left text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400',
            ]"
          >
            {{ group.heading }}
          </th>
          <td :colspan="columns.length"></td>
        </tr>
        <tr v-for="row in group.rows" :key="row.label" class="border-t border-gray-100 dark:border-gray-700/60">
          <th
            scope="row"
            :class="[
              LABEL_CELL,
              'text-left text-gray-700 dark:text-gray-300',
              row.strong ? 'font-semibold' : 'font-normal',
            ]"
          >
            {{ row.label }}
          </th>
          <td
            v-for="column in columns"
            :key="column.year"
            class="px-3 py-2 text-right text-gray-900 dark:text-gray-100"
            :class="{ 'font-semibold': row.strong }"
          >
            <input
              v-if="row.kind === 'headcount'"
              type="number"
              step="0.1"
              min="0"
              class="input w-24 ml-auto text-right text-sm"
              :aria-label="`Headcount for ${column.year}`"
              :value="headcounts[column.year]"
              @input="$emit('update:headcount', column.year, $event.target.value)"
            />
            <SkeletonBar v-else-if="isPending(column, row)" class="w-16" />
            <template v-else>
              {{ display(column, row) }}
              <span
                v-if="row.share && column.summary && row.value(column) !== null"
                class="block text-xs font-normal text-gray-500 dark:text-gray-400"
              >
                {{ formatShare(row.value(column), column.summary.total) }}
              </span>
            </template>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { formatNumber, formatPercent, formatShare, formatWholeDollars } from '../lib/format.js'
import { summaryRowGroups } from '../lib/yearly-revenue.js'
import SkeletonBar from './SkeletonBar.vue'

const LABEL_CELL = 'sticky left-0 z-10 bg-white dark:bg-gray-800 pr-3 py-2 whitespace-nowrap'

const props = defineProps({
  // Each column is { year, loading, error, summary, priorLoading, growth }; summary is null until it loads.
  columns: { type: Array, required: true },
  categories: { type: Array, required: true },
  headcounts: { type: Object, required: true },
  currentYear: { type: Number, required: true },
})

defineEmits(['update:headcount'])

const rowGroups = computed(() => summaryRowGroups(props.categories))

function isPending(column, row) {
  if (column.loading) return true
  return Boolean(column.summary) && row.value(column) === null && column.priorLoading
}

function display(column, row) {
  if (!column.summary) return '—'
  const value = row.value(column)
  if (value === null) return '—'
  if (row.kind === 'count') return formatNumber(value)
  if (row.kind === 'growth') return `${value > 0 ? '+' : ''}${formatPercent(value, 1)}`
  return formatWholeDollars(value)
}
</script>
