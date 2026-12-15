<template>
  <div class="inline-flex items-center gap-2">
    <span :id="labelId" class="text-xs font-medium text-gray-500 dark:text-gray-400">{{ label }}</span>
    <div
      role="group"
      :aria-labelledby="labelId"
      class="inline-flex rounded-lg border border-gray-300 dark:border-gray-600 overflow-hidden text-xs font-semibold"
    >
      <button
        v-for="option in options"
        :key="option.value"
        type="button"
        :aria-pressed="modelValue === option.value"
        class="px-3 py-1.5"
        :class="
          modelValue === option.value
            ? 'bg-primary-600 text-white'
            : 'bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:text-primary-600'
        "
        @click="emit('update:modelValue', option.value)"
      >
        {{ option.label }}
      </button>
    </div>
  </div>
</template>

<script setup>
import { useId } from 'vue'

defineProps({
  modelValue: { type: String, required: true },
  label: { type: String, required: true },
  options: { type: Array, required: true },
})

const emit = defineEmits(['update:modelValue'])

const labelId = useId()
</script>
