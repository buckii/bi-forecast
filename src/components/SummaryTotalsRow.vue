<template>
  <tr class="font-bold text-gray-900 dark:text-gray-100">
    <td v-if="ranked" :class="[STICKY_COUNT, cellClass]"></td>
    <th scope="row" :class="[STICKY_CLIENT, ranked && BESIDE_COUNT, cellClass]">TOTAL</th>
    <td
      v-for="columnKey in columnKeys"
      :key="columnKey"
      :class="[cellClass, 'px-3 text-right tabular-nums whitespace-nowrap']"
    >
      <SkeletonBar v-if="pendingColumns.includes(columnKey)" class="w-16" />
      <template v-else>{{ formatCell(columnTotals[columnKey]) }}</template>
    </td>
    <td :class="[STICKY_TOTAL, cellClass]">
      <SkeletonBar v-if="pendingColumns.length" class="w-20" />
      <template v-else>{{ formatValue(grandTotal) }}</template>
    </td>
    <td :class="[cellClass, 'px-3 text-right tabular-nums whitespace-nowrap']">
      <SkeletonBar v-if="pendingColumns.length" class="w-10" />
      <template v-else>{{ grandTotal ? '100%' : '' }}</template>
    </td>
    <td v-if="ranked" :class="cellClass"></td>
  </tr>
</template>

<script>
// Narrow on a phone so at least one month fits between the pinned client and total columns.
export const STICKY_CLIENT =
  'sticky left-0 px-3 text-left max-w-[7rem] sm:max-w-[16rem] truncate shadow-[inset_-1px_0_0_theme(colors.gray.200)] dark:shadow-[inset_-1px_0_0_theme(colors.gray.700)]'
// The row number stays in view from tablet width up; on a phone it scrolls away to leave room for a month.
export const STICKY_COUNT = 'sm:sticky sm:left-0 w-10 min-w-[2.5rem] px-2 text-right tabular-nums font-normal'
export const BESIDE_COUNT = 'sm:left-10'
export const STICKY_TOTAL =
  'sticky right-0 px-3 text-right tabular-nums whitespace-nowrap shadow-[inset_1px_0_0_theme(colors.gray.200)] dark:shadow-[inset_1px_0_0_theme(colors.gray.700)]'
</script>

<script setup>
import { computed } from 'vue'
import SkeletonBar from './SkeletonBar.vue'

const props = defineProps({
  // Which side of the client rows this copy sits on, so its rule faces them.
  edge: { type: String, required: true, validator: (value) => ['top', 'bottom'].includes(value) },
  columnKeys: { type: Array, required: true },
  columnTotals: { type: Object, required: true },
  pendingColumns: { type: Array, default: () => [] },
  grandTotal: { type: Number, required: true },
  formatCell: { type: Function, required: true },
  formatValue: { type: Function, required: true },
  ranked: { type: Boolean, default: false },
})

const cellClass = computed(() => [
  'py-2 bg-white dark:bg-gray-800 border-gray-300 dark:border-gray-600',
  props.edge === 'top' ? 'border-b-2' : 'border-t-2',
])
</script>
