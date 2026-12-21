<template>
  <div
    v-if="dealScenario.active"
    role="status"
    class="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100"
  >
    <p>
      <span class="mr-2 inline-flex rounded-full bg-amber-500 px-2 py-0.5 text-xs font-semibold text-white">
        Scenario
      </span>
      Weighted sales use "{{ dealScenario.label }}", not Pipedrive's probabilities. This is not the real forecast.
    </p>
    <button type="button" class="font-medium underline print:hidden" @click="dealScenario.resetToActual()">
      Back to actual
    </button>
  </div>
</template>

<script setup>
import { useDealScenarioStore } from '../stores/dealScenario.js'

const dealScenario = useDealScenarioStore()
</script>
