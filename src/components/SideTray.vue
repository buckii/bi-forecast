<template>
  <div
    v-if="open"
    class="fixed inset-0 flex justify-end bg-black/40 print:hidden"
    :class="layer"
    @click.self="requestClose"
  >
    <div
      role="dialog"
      aria-modal="true"
      :aria-labelledby="titleId"
      class="relative h-full w-full sm:max-w-xl bg-white dark:bg-gray-800 shadow-xl flex flex-col"
      @keydown.esc.stop="requestClose"
    >
      <div class="flex items-start justify-between gap-4 px-4 pt-4 pb-3 sm:px-6 sm:pt-6 shrink-0">
        <div class="min-w-0">
          <h2 :id="titleId" class="text-lg font-semibold text-gray-900 dark:text-gray-100 break-words">{{ title }}</h2>
          <p v-if="subtitle" class="text-sm text-gray-500 dark:text-gray-400">{{ subtitle }}</p>
        </div>
        <button
          ref="closeButton"
          type="button"
          class="p-2.5 -m-1 shrink-0 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
          aria-label="Close"
          @click="requestClose"
        >
          <XMarkIcon class="w-6 h-6" aria-hidden="true" />
        </button>
      </div>

      <div class="flex-1 min-h-0 overflow-y-auto px-4 pb-6 sm:px-6">
        <slot />
      </div>

      <div
        v-if="confirmingDiscard"
        class="absolute inset-0 flex items-center justify-center bg-black/30 p-4"
        role="alertdialog"
        aria-modal="true"
        :aria-labelledby="discardId"
      >
        <div class="card w-full max-w-sm space-y-4">
          <p :id="discardId" class="font-medium text-gray-900 dark:text-gray-100">Discard your changes?</p>
          <div class="flex justify-end gap-2">
            <button type="button" class="btn-secondary" @click="emit('close')">Discard</button>
            <button ref="keepButton" type="button" class="btn-primary" @click="confirmingDiscard = false">
              Keep editing
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { nextTick, onBeforeUnmount, ref, useId, watch } from 'vue'
import { XMarkIcon } from '@heroicons/vue/24/outline'

const props = defineProps({
  open: { type: Boolean, required: true },
  title: { type: String, required: true },
  subtitle: { type: String, default: '' },
  dirty: { type: Boolean, default: false },
  layer: { type: String, default: 'z-50' },
})

const emit = defineEmits(['close'])

const titleId = useId()
const discardId = useId()
const closeButton = ref(null)
const keepButton = ref(null)
const confirmingDiscard = ref(false)

async function requestClose() {
  if (!props.dirty) return emit('close')
  confirmingDiscard.value = true
  await nextTick()
  keepButton.value?.focus()
}

watch(
  () => props.open,
  async (isOpen) => {
    confirmingDiscard.value = false
    if (!isOpen) return
    await nextTick()
    closeButton.value?.focus()
  },
  { immediate: true },
)

const warnBeforeLeaving = (event) => event.preventDefault()
watch(
  () => props.open && props.dirty,
  (hasUnsaved) => {
    if (hasUnsaved) window.addEventListener('beforeunload', warnBeforeLeaving)
    else window.removeEventListener('beforeunload', warnBeforeLeaving)
  },
)
onBeforeUnmount(() => window.removeEventListener('beforeunload', warnBeforeLeaving))
</script>
