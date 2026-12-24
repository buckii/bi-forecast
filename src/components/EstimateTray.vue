<template>
  <SideTray :open="open" :title="title" :subtitle="subtitle" :dirty="isDirty" layer="z-[60]" @close="emit('close')">
    <form class="space-y-4" @submit.prevent="save">
      <template v-if="!client">
        <ComboBox v-model="form.pod" :options="podOptions" label="Pod" :disabled="!canEdit" />
        <ComboBox
          v-model="form.product"
          :options="productOptions"
          label="Product (optional)"
          placeholder="Pick or type a product"
          allow-custom
          :disabled="!canEdit"
        />
      </template>

      <div>
        <label :for="amountId" class="block text-sm font-medium text-gray-700 dark:text-gray-300">Amount ($)</label>
        <input
          :id="amountId"
          v-model.number="form.amount"
          type="number"
          step="100"
          inputmode="decimal"
          class="input mt-1"
          :disabled="!canEdit"
          required
        />
      </div>

      <ComboBox
        v-model="form.month"
        :options="monthOptions"
        label="Month"
        placeholder="No month"
        :disabled="!canEdit"
      />
      <p class="-mt-2 text-xs text-gray-500 dark:text-gray-400">
        With a month, it shows in that month. With no month, it counts only in the year's total.
      </p>

      <div>
        <label :for="descriptionId" class="block text-sm font-medium text-gray-700 dark:text-gray-300"
          >Description</label
        >
        <input
          :id="descriptionId"
          v-model="form.description"
          type="text"
          maxlength="500"
          class="input mt-1"
          placeholder="What the work is"
          :disabled="!canEdit"
        />
      </div>

      <ComboBox v-model="form.ownerId" :options="ownerOptions" label="Owner" :disabled="!canEdit" />

      <p v-if="errorMessage" role="alert" class="text-sm text-red-600 dark:text-red-400">{{ errorMessage }}</p>
      <p v-if="!canEdit" class="text-sm text-gray-500 dark:text-gray-400">
        Only an admin, this estimate's owner, or the client's owner or project lead can change it.
      </p>

      <div v-if="canEdit" class="flex flex-wrap items-center gap-2 pt-2">
        <button type="submit" class="btn-primary" :disabled="saving">
          {{ entry ? 'Save estimate' : 'Add estimate' }}
        </button>
        <button v-if="entry" type="button" class="btn-secondary" :disabled="saving" @click="remove">
          Remove estimate
        </button>
      </div>
    </form>
  </SideTray>
</template>

<script setup>
import { computed, ref, useId, watch } from 'vue'
import { formatMonth } from '../lib/format.js'
import ComboBox from './ComboBox.vue'
import SideTray from './SideTray.vue'

const props = defineProps({
  open: { type: Boolean, required: true },
  // The estimate to change, or null to add one.
  entry: { type: Object, default: null },
  // The client a new estimate is for; null for new business.
  client: { type: String, default: null },
  year: { type: Number, required: true },
  pods: { type: Array, required: true },
  products: { type: Array, required: true },
  users: { type: Array, required: true },
  currentUserId: { type: String, required: true },
  canEdit: { type: Boolean, required: true },
  // Resolves once saved; throws with the server's message.
  onSave: { type: Function, required: true },
  onDelete: { type: Function, required: true },
})

const emit = defineEmits(['close'])

const amountId = useId()
const descriptionId = useId()
const form = ref({})
const initial = ref('')
const saving = ref(false)
const errorMessage = ref('')

const fieldsOf = (entry) => ({
  pod: entry?.pod ?? null,
  product: entry?.product ?? null,
  amount: entry?.amount ?? null,
  month: entry?.month ?? null,
  description: entry?.description ?? '',
  ownerId: entry ? entry.ownerId : props.currentUserId,
})

watch(
  () => [props.open, props.entry],
  () => {
    form.value = fieldsOf(props.entry)
    initial.value = JSON.stringify(form.value)
    errorMessage.value = ''
  },
  { immediate: true },
)

const isDirty = computed(() => props.canEdit && JSON.stringify(form.value) !== initial.value)

const title = computed(() => (props.entry ? 'Unidentified revenue' : 'Add unidentified revenue'))
const subtitle = computed(() => props.client || 'New business')

const podOptions = computed(() => props.pods.map((pod) => ({ value: pod, label: pod })))
const productOptions = computed(() => props.products.map((product) => ({ value: product, label: product })))
const ownerOptions = computed(() => props.users.map((user) => ({ value: user.id, label: user.name })))
const monthOptions = computed(() =>
  Array.from({ length: 12 }, (_unused, index) => {
    const month = `${props.year}-${String(index + 1).padStart(2, '0')}`
    return { value: month, label: formatMonth(month) }
  }),
)

async function save() {
  saving.value = true
  errorMessage.value = ''
  try {
    await props.onSave({ ...form.value, client: props.entry?.client ?? props.client, id: props.entry?.id })
    initial.value = JSON.stringify(form.value)
    emit('close')
  } catch (err) {
    errorMessage.value = err.message
  } finally {
    saving.value = false
  }
}

async function remove() {
  saving.value = true
  errorMessage.value = ''
  try {
    await props.onDelete(props.entry.id)
    emit('close')
  } catch (err) {
    errorMessage.value = err.message
  } finally {
    saving.value = false
  }
}
</script>
