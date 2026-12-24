<template>
  <div class="relative">
    <label
      :for="inputId"
      class="block text-sm font-medium text-gray-700 dark:text-gray-300"
      :class="{ 'sr-only': hideLabel }"
    >
      {{ label }}
    </label>
    <div class="relative" :class="{ 'mt-1': !hideLabel }">
      <input
        :id="inputId"
        ref="input"
        v-model="query"
        type="text"
        role="combobox"
        autocomplete="off"
        aria-autocomplete="list"
        :aria-expanded="isOpen"
        :aria-controls="listId"
        :aria-activedescendant="activeIndex >= 0 ? optionId(activeIndex) : undefined"
        :placeholder="placeholder"
        :disabled="disabled"
        class="input pr-11"
        @focus="onFocus"
        @input="onInput"
        @keydown.down.prevent="move(1)"
        @keydown.up.prevent="move(-1)"
        @keydown.enter="onEnter"
        @keydown.esc="onEscape"
        @blur="onBlur"
      />
      <button
        v-if="query && !disabled"
        type="button"
        class="absolute inset-y-0 right-0 w-11 flex items-center justify-center text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
        :aria-label="`Clear ${label}`"
        @mousedown.prevent
        @click="clear"
      >
        <XMarkIcon class="w-4 h-4" aria-hidden="true" />
      </button>
    </div>
    <ul
      v-show="isOpen"
      :id="listId"
      role="listbox"
      :aria-label="label"
      class="absolute z-20 mt-1 max-h-64 w-full overflow-y-auto rounded-md border border-gray-200 bg-white py-1 text-sm shadow-lg dark:border-gray-600 dark:bg-gray-800"
    >
      <li
        v-for="(option, index) in filtered"
        :id="optionId(index)"
        :key="String(option.value)"
        role="option"
        :aria-selected="option.value === modelValue"
        class="cursor-pointer px-3 py-2"
        :class="
          index === activeIndex
            ? 'bg-primary-600 text-white'
            : 'text-gray-900 hover:bg-gray-100 dark:text-gray-100 dark:hover:bg-gray-700'
        "
        @mousedown.prevent="choose(option)"
      >
        {{ option.label }}
      </li>
      <li v-if="!filtered.length" class="px-3 py-2 text-gray-500 dark:text-gray-400">
        {{ allowCustom ? 'Press Enter to use what you typed' : 'No matches' }}
      </li>
    </ul>
  </div>
</template>

<script setup>
import { computed, ref, useId, watch } from 'vue'
import { XMarkIcon } from '@heroicons/vue/24/outline'

const props = defineProps({
  modelValue: { type: [String, Number, null], default: null },
  options: { type: Array, required: true },
  label: { type: String, required: true },
  hideLabel: { type: Boolean, default: false },
  placeholder: { type: String, default: '' },
  disabled: { type: Boolean, default: false },
  allowCustom: { type: Boolean, default: false },
})

const emit = defineEmits(['update:modelValue'])

const inputId = useId()
const listId = useId()
const input = ref(null)
const query = ref('')
const isOpen = ref(false)
const isFiltering = ref(false)
const activeIndex = ref(-1)

const optionId = (index) => `${listId}-option-${index}`

const labelFor = (value) => {
  const option = props.options.find((candidate) => candidate.value === value)
  return option ? option.label : props.allowCustom && value ? String(value) : ''
}

const filtered = computed(() => {
  if (!isFiltering.value) return props.options
  const needle = query.value.trim().toLowerCase()
  return props.options.filter((option) => option.label.toLowerCase().includes(needle))
})

watch(
  () => [props.modelValue, props.options],
  () => {
    if (!isOpen.value) query.value = labelFor(props.modelValue)
  },
  { immediate: true },
)

function open() {
  isOpen.value = true
  activeIndex.value = filtered.value.findIndex((option) => option.value === props.modelValue)
}

function close() {
  isOpen.value = false
  isFiltering.value = false
  activeIndex.value = -1
}

function onFocus(event) {
  event.target.select()
  open()
}

function onInput() {
  isFiltering.value = true
  isOpen.value = true
  activeIndex.value = filtered.value.length ? 0 : -1
}

function move(step) {
  if (!isOpen.value) return open()
  const count = filtered.value.length
  if (!count) return
  activeIndex.value = (activeIndex.value + step + count) % count
}

function choose(option) {
  emit('update:modelValue', option.value)
  query.value = option.label
  close()
}

function commitTyped() {
  const typed = query.value.trim()
  if (props.allowCustom && typed) emit('update:modelValue', typed)
  else query.value = labelFor(props.modelValue)
  close()
}

function onEnter(event) {
  if (!isOpen.value) return
  event.preventDefault()
  const option = filtered.value[activeIndex.value]
  if (option) choose(option)
  else commitTyped()
}

function onEscape() {
  if (isFiltering.value) query.value = labelFor(props.modelValue)
  close()
}

function onBlur() {
  if (!isOpen.value) return
  if (isFiltering.value) commitTyped()
  else close()
}

function clear() {
  emit('update:modelValue', null)
  query.value = ''
  input.value?.focus()
}
</script>
