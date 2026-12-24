<template>
  <SideTray :open="open" :title="`${year} goals`" :dirty="isDirty" @close="emit('close')">
    <form class="space-y-4" @submit.prevent="save">
      <div>
        <label :for="revenueId" class="block text-sm font-medium text-gray-700 dark:text-gray-300"
          >Revenue goal ($)</label
        >
        <input
          :id="revenueId"
          v-model.number="form.revenue"
          type="number"
          min="0"
          step="10000"
          inputmode="decimal"
          class="input mt-1"
        />
      </div>
      <div>
        <label :for="marginId" class="block text-sm font-medium text-gray-700 dark:text-gray-300">
          Net profit margin goal (%)
        </label>
        <input
          :id="marginId"
          v-model.number="form.netMargin"
          type="number"
          min="0"
          max="100"
          step="1"
          inputmode="decimal"
          class="input mt-1"
        />
      </div>
      <p v-if="errorMessage" role="alert" class="text-sm text-red-600 dark:text-red-400">{{ errorMessage }}</p>
      <button type="submit" class="btn-primary" :disabled="saving || !isDirty">Save goals</button>
    </form>
  </SideTray>
</template>

<script setup>
import { computed, ref, useId, watch } from 'vue'
import SideTray from './SideTray.vue'

const props = defineProps({
  open: { type: Boolean, required: true },
  year: { type: Number, required: true },
  goal: { type: Object, default: null },
  // Resolves once saved; throws with the server's message.
  onSave: { type: Function, required: true },
})

const emit = defineEmits(['close'])

const revenueId = useId()
const marginId = useId()
const form = ref({})
const initial = ref('')
const saving = ref(false)
const errorMessage = ref('')

// A cleared number input gives '', which the server reads as a blank goal.
const blankToNull = (value) => (value === '' || value === undefined ? null : value)

watch(
  () => props.open,
  () => {
    form.value = { revenue: props.goal?.revenue ?? null, netMargin: props.goal?.netMargin ?? null }
    initial.value = JSON.stringify(form.value)
    errorMessage.value = ''
  },
  { immediate: true },
)

const isDirty = computed(() => JSON.stringify(form.value) !== initial.value)

async function save() {
  saving.value = true
  errorMessage.value = ''
  try {
    await props.onSave({ revenue: blankToNull(form.value.revenue), netMargin: blankToNull(form.value.netMargin) })
    emit('close')
  } catch (err) {
    errorMessage.value = err.message
  } finally {
    saving.value = false
  }
}
</script>
