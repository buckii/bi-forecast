<template>
  <div class="relative flex flex-wrap items-end gap-2">
    <div v-for="field in dateFields" :key="field.id">
      <label :for="field.id" class="block text-xs font-medium text-gray-500 dark:text-gray-400 mb-1">
        {{ field.label }}
      </label>
      <input
        :id="field.id"
        type="date"
        :class="DATE_CLASSES"
        :value="editing?.id === field.id ? editing.date : field.date"
        :min="firstDateOfMonth(bounds.earliest)"
        :max="lastDateOfMonth(bounds.latest)"
        :disabled="disabled"
        @change="chooseDate(field, $event.target.value)"
        @blur="finishEditing(field, $event.target)"
      />
    </div>

    <div class="flex items-center gap-1">
      <button
        type="button"
        class="btn-secondary px-2.5"
        aria-label="Previous period"
        :disabled="disabled || !canShift(-span)"
        @click="shiftPeriod(-span)"
      >
        <ChevronLeftIcon class="w-4 h-4" aria-hidden="true" />
      </button>
      <button
        type="button"
        class="btn-secondary px-2.5"
        aria-label="Next period"
        :disabled="disabled || !canShift(span)"
        @click="shiftPeriod(span)"
      >
        <ChevronRightIcon class="w-4 h-4" aria-hidden="true" />
      </button>
    </div>

    <div ref="quickRanges" class="xl:relative" @keydown.esc="quickRangesOpen = false">
      <button
        type="button"
        class="btn-secondary flex items-center gap-2"
        :disabled="disabled"
        :aria-expanded="quickRangesOpen"
        @click="toggleQuickRanges"
      >
        <CalendarDaysIcon class="w-4 h-4" aria-hidden="true" />
        Quick ranges
        <ChevronDownIcon class="w-4 h-4 xl:hidden" aria-hidden="true" />
        <ChevronRightIcon class="w-4 h-4 hidden xl:block" aria-hidden="true" />
      </button>

      <div
        v-if="quickRangesOpen"
        class="absolute left-0 top-full mt-2 xl:left-full xl:top-0 xl:mt-0 xl:ml-2 z-30 w-[min(34rem,calc(100vw-2rem))] rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 shadow-lg p-4 space-y-3"
      >
        <div
          v-if="yearRanges.length"
          class="flex flex-wrap items-center gap-1.5 pb-3 border-b border-gray-200 dark:border-gray-700"
        >
          <button
            v-for="range in yearRanges"
            :key="range.label"
            type="button"
            :class="['chip text-xs', isSelected(range) && 'chip-selected']"
            :aria-pressed="isSelected(range)"
            @click="chooseYears(range)"
          >
            {{ range.label }}
          </button>
          <slot name="year-ranges-note" />
        </div>

        <div class="flex items-center gap-2">
          <span class="text-[11px] font-semibold uppercase tracking-[0.12em] text-gray-500 dark:text-gray-400">
            Quick ranges
          </span>
          <button
            type="button"
            class="p-1 rounded-full text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700"
            aria-label="Previous year"
            @click="quickYear--"
          >
            <ChevronLeftIcon class="w-4 h-4" aria-hidden="true" />
          </button>
          <span class="text-sm font-semibold text-gray-900 dark:text-gray-100 tabular-nums w-12 text-center">
            {{ quickYear }}
          </span>
          <button
            type="button"
            class="p-1 rounded-full text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700"
            aria-label="Next year"
            @click="quickYear++"
          >
            <ChevronRightIcon class="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div v-for="(ranges, rowIndex) in [periodRanges, monthRanges]" :key="rowIndex" class="flex flex-wrap gap-1.5">
          <button
            v-for="range in ranges"
            :key="range.label"
            type="button"
            :class="['chip text-xs', isSelected(range) && 'chip-selected']"
            :aria-pressed="isSelected(range)"
            @click="chooseRange(range)"
          >
            {{ range.label }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { CalendarDaysIcon, ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon } from '@heroicons/vue/24/outline'
import { onClickOutside } from '@vueuse/core'
import { computed, ref } from 'vue'
import {
  firstDateOfMonth,
  isSelectableMonth,
  lastDateOfMonth,
  monthBounds,
  monthSpan,
  shiftMonth,
} from '../lib/month-keys.js'

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const DATE_CLASSES =
  'block rounded-lg border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-sm font-medium text-gray-900 dark:text-gray-100 py-2 px-3 shadow-sm focus:border-primary-500 focus:ring-primary-500 disabled:opacity-50 dark:[color-scheme:dark]'

const props = defineProps({
  start: { type: String, required: true },
  end: { type: String, required: true },
  disabled: { type: Boolean, default: false },
  maxMonths: { type: Number, default: Infinity },
  // Whole-year ranges shown above the rest, as { label, start, end }.
  yearRanges: { type: Array, default: () => [] },
})

const emit = defineEmits(['update:start', 'update:end', 'choose-years', 'choose-range'])

const thisYear = new Date().getFullYear()
const bounds = monthBounds()
const dateFields = computed(() => [
  { id: 'month-range-start', label: 'From', date: firstDateOfMonth(props.start), choose: setStart },
  { id: 'month-range-end', label: 'To', date: lastDateOfMonth(props.end), choose: setEnd },
])
const span = computed(() => monthSpan(props.start, props.end))

const quickRanges = ref(null)
const quickRangesOpen = ref(false)
const quickYear = ref(thisYear)
onClickOutside(quickRanges, () => (quickRangesOpen.value = false))

const monthKey = (month) => `${quickYear.value}-${String(month).padStart(2, '0')}`

const periodRanges = computed(() => [
  { label: 'Full year', start: monthKey(1), end: monthKey(12) },
  ...[0, 1, 2, 3].map((quarter) => ({
    label: `Q${quarter + 1} · ${MONTH_NAMES[quarter * 3]}–${MONTH_NAMES[quarter * 3 + 2]}`,
    start: monthKey(quarter * 3 + 1),
    end: monthKey(quarter * 3 + 3),
  })),
])

const monthRanges = computed(() =>
  MONTH_NAMES.map((name, index) => ({
    label: `${name} ${String(quickYear.value).slice(2)}`,
    start: monthKey(index + 1),
    end: monthKey(index + 1),
  })),
)

function isSelected(range) {
  return props.start === range.start && props.end === range.end
}

/** Opens on the year the current period starts in. */
function toggleQuickRanges() {
  if (!quickRangesOpen.value) quickYear.value = Number(props.start.slice(0, 4))
  quickRangesOpen.value = !quickRangesOpen.value
}

function chooseRange(range) {
  update(range.start, range.end)
  quickRangesOpen.value = false
  emit('choose-range')
}

function chooseYears(range) {
  emit('choose-years')
  chooseRange(range)
}

// The date being edited, left as typed until blur: rewriting it mid-edit would garble the typing.
const editing = ref(null)

/** Any day picks its whole month. A cleared or half-typed date is ignored, and blur puts the old one back. */
function chooseDate(field, date) {
  editing.value = { id: field.id, date }
  const monthKey = date.slice(0, -3)
  if (isSelectableMonth(monthKey)) field.choose(monthKey)
}

function finishEditing(field, input) {
  editing.value = null
  input.value = field.date
}

function update(start, end) {
  emit('update:start', start)
  emit('update:end', end)
}

/** A start past the end, or too far before it, pulls the end along. */
function setStart(start) {
  let end = props.end
  if (end < start) end = start
  if (monthSpan(start, end) > props.maxMonths) end = shiftMonth(start, props.maxMonths - 1)
  update(start, end)
}

function setEnd(end) {
  let start = props.start
  if (start > end) start = end
  if (monthSpan(start, end) > props.maxMonths) start = shiftMonth(end, -(props.maxMonths - 1))
  update(start, end)
}

function canShift(offset) {
  return isSelectableMonth(shiftMonth(props.start, offset)) && isSelectableMonth(shiftMonth(props.end, offset))
}

function shiftPeriod(offset) {
  update(shiftMonth(props.start, offset), shiftMonth(props.end, offset))
}
</script>
