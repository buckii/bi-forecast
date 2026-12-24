<template>
  <SideTray
    :open="open"
    title="Save a snapshot"
    :subtitle="`The ${year} plan as it stands now`"
    :dirty="isDirty"
    @close="emit('close')"
  >
    <form class="space-y-4" @submit.prevent="save">
      <p class="text-sm text-gray-600 dark:text-gray-300">
        A snapshot keeps every client's plan exactly as it is now, so you can compare later versions with it. It never
        changes after it is saved.
      </p>
      <div>
        <label :for="nameId" class="block text-sm font-medium text-gray-700 dark:text-gray-300">Name</label>
        <input
          :id="nameId"
          v-model="name"
          type="text"
          maxlength="100"
          class="input mt-1"
          :placeholder="`e.g. ${year} budget`"
          required
        />
      </div>
      <p v-if="errorMessage" role="alert" class="text-sm text-red-600 dark:text-red-400">{{ errorMessage }}</p>
      <button type="submit" class="btn-primary" :disabled="saving || !name.trim()">
        {{ saving ? 'Saving snapshot…' : 'Save snapshot' }}
      </button>
    </form>
  </SideTray>
</template>

<script setup>
import { computed, ref, useId, watch } from 'vue'
import SideTray from './SideTray.vue'

const props = defineProps({
  open: { type: Boolean, required: true },
  year: { type: Number, required: true },
  // Resolves once saved; throws with the server's message.
  onSave: { type: Function, required: true },
})

const emit = defineEmits(['close'])

const nameId = useId()
const name = ref('')
const saving = ref(false)
const errorMessage = ref('')

const isDirty = computed(() => Boolean(name.value.trim()) || saving.value)

watch(
  () => props.open,
  () => {
    name.value = ''
    errorMessage.value = ''
  },
)

async function save() {
  saving.value = true
  errorMessage.value = ''
  try {
    await props.onSave(name.value.trim())
    name.value = ''
    emit('close')
  } catch (err) {
    errorMessage.value = err.message
  } finally {
    saving.value = false
  }
}
</script>
