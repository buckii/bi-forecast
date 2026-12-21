import { useStorage } from '@vueuse/core'
import { defineStore } from 'pinia'
import { computed } from 'vue'
import { isScenario, SCENARIO_DEFAULTS, scenarioLabel, scenarioParams } from '../lib/deal-scenarios.js'

/** The open-deal scenario this viewer picked, kept in this browser between visits. */
export const useDealScenarioStore = defineStore('dealScenario', () => {
  const scenario = useStorage('bi-forecast:deal-scenario', { ...SCENARIO_DEFAULTS }, localStorage, {
    mergeDefaults: true,
  })

  const active = computed(() => isScenario(scenario.value))
  const label = computed(() => scenarioLabel(scenario.value))
  const params = computed(() => scenarioParams(scenario.value))

  function resetToActual() {
    scenario.value = { ...scenario.value, type: 'actual' }
  }

  return { scenario, active, label, params, resetToActual }
})
