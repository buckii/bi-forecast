<template>
  <div class="flex flex-wrap items-center gap-2">
    <SegmentedToggle :model-value="selected" label="Weighted sales" :options="options" @update:model-value="choose" />

    <label
      v-if="selected === 'multiply'"
      class="inline-flex items-center gap-1 text-xs text-gray-600 dark:text-gray-300"
    >
      Probability ×
      <input
        type="number"
        class="input w-16 py-1 text-xs"
        :min="FACTOR_LIMITS.min"
        :max="FACTOR_LIMITS.max"
        step="0.5"
        :value="dealScenario.scenario.factor"
        @change="setNumber('factor', $event.target, FACTOR_LIMITS)"
      />
    </label>

    <label
      v-if="selected === 'threshold'"
      class="inline-flex items-center gap-1 text-xs text-gray-600 dark:text-gray-300"
    >
      Deals at
      <input
        type="number"
        class="input w-16 py-1 text-xs"
        :min="MIN_PROBABILITY_LIMITS.min"
        :max="MIN_PROBABILITY_LIMITS.max"
        step="5"
        :value="dealScenario.scenario.min"
        @change="setNumber('min', $event.target, MIN_PROBABILITY_LIMITS)"
      />
      % or more count as 100%
    </label>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { FACTOR_LIMITS, MIN_PROBABILITY_LIMITS } from '../lib/deal-scenarios.js'
import { useDealScenarioStore } from '../stores/dealScenario.js'
import { useRevenueStore } from '../stores/revenue'
import SegmentedToggle from './SegmentedToggle.vue'

const revenueStore = useRevenueStore()
const dealScenario = useDealScenarioStore()

const options = computed(() => [
  { value: 'off', label: 'Off' },
  { value: 'actual', label: 'Actual' },
  { value: 'multiply', label: `×${dealScenario.scenario.factor}` },
  { value: 'threshold', label: `≥${dealScenario.scenario.min}% as 100%` },
])

const selected = computed(() => (revenueStore.includeWeightedSales ? dealScenario.scenario.type : 'off'))

function choose(value) {
  revenueStore.includeWeightedSales = value !== 'off'
  dealScenario.scenario = { ...dealScenario.scenario, type: value === 'off' ? 'actual' : value }
}

/** Out-of-range or cleared input snaps to the nearest allowed value. */
function setNumber(field, input, { min, max }) {
  const typed = Number(input.value)
  const value = input.value === '' || !Number.isFinite(typed) ? dealScenario.scenario[field] : typed
  const clamped = Math.min(max, Math.max(min, value))
  input.value = clamped
  dealScenario.scenario = { ...dealScenario.scenario, [field]: clamped }
}
</script>
