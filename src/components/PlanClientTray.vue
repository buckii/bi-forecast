<template>
  <SideTray
    :open="Boolean(row)"
    :title="row?.client || ''"
    :subtitle="subtitle"
    :dirty="isDirty"
    @close="emit('close')"
  >
    <template v-if="row">
      <section aria-labelledby="plan-breakdown" class="space-y-2">
        <h3 id="plan-breakdown" class="text-sm font-semibold text-gray-900 dark:text-gray-100">
          What the {{ year }} plan is made of
        </h3>
        <dl class="text-sm">
          <div
            v-for="component in breakdown"
            :key="component.component"
            class="flex justify-between gap-4 py-1 border-b border-gray-100 dark:border-gray-700"
          >
            <dt class="flex items-center gap-2 text-gray-700 dark:text-gray-300">
              <span
                class="w-2.5 h-2.5 rounded-sm"
                :style="{ backgroundColor: component.color }"
                aria-hidden="true"
              ></span>
              {{ component.label }}
            </dt>
            <dd class="tabular-nums text-gray-900 dark:text-gray-100">{{ formatWholeDollars(component.amount) }}</dd>
          </div>
          <div class="flex justify-between gap-4 py-1 font-semibold">
            <dt class="text-gray-900 dark:text-gray-100">Plan</dt>
            <dd class="tabular-nums text-gray-900 dark:text-gray-100">{{ formatWholeDollars(row.total) }}</dd>
          </div>
        </dl>
        <p class="text-xs text-gray-500 dark:text-gray-400">
          Last year {{ formatWholeDollars(row.priorYear) }}. Invoiced and journal entries so far this year
          {{ formatWholeDollars(row.actualToDate) }}.
        </p>
      </section>

      <section aria-labelledby="plan-estimates" class="mt-6 space-y-2">
        <div class="flex items-center justify-between gap-3">
          <h3 id="plan-estimates" class="text-sm font-semibold text-gray-900 dark:text-gray-100">
            Unidentified revenue
          </h3>
          <button v-if="canEdit" type="button" class="btn-secondary text-sm" @click="emit('add-estimate', row.client)">
            Add estimate
          </button>
        </div>
        <p v-if="!entries.length" class="text-sm text-gray-500 dark:text-gray-400">
          Nothing entered beyond what QuickBooks and Pipedrive already show.
        </p>
        <ul v-else class="divide-y divide-gray-100 dark:divide-gray-700">
          <li v-for="entry in entries" :key="entry.id">
            <button
              type="button"
              class="w-full min-h-[44px] flex justify-between gap-4 py-2 text-left text-sm hover:bg-gray-50 dark:hover:bg-gray-700/50"
              @click="emit('open-estimate', entry)"
            >
              <span class="min-w-0">
                <span class="block truncate text-gray-900 dark:text-gray-100">{{
                  entry.description || 'Estimate'
                }}</span>
                <span class="block text-xs text-gray-500 dark:text-gray-400">
                  {{ entry.month ? formatMonth(entry.month) : 'No month' }}
                </span>
              </span>
              <span class="shrink-0 tabular-nums">{{ formatWholeDollars(entry.amount) }}</span>
            </button>
          </li>
        </ul>
      </section>

      <form class="mt-6 space-y-4" @submit.prevent="save">
        <h3 class="text-sm font-semibold text-gray-900 dark:text-gray-100">Team and notes</h3>
        <ComboBox v-model="form.ownerId" :options="userOptions" label="Relationship owner" :disabled="!isAdmin" />
        <ComboBox v-model="form.projectLeadId" :options="userOptions" label="Project lead" :disabled="!isAdmin" />
        <ComboBox v-model="form.pod" :options="podOptions" label="Pod" :disabled="!isAdmin" />
        <label class="flex items-center gap-2 min-h-[44px] text-sm text-gray-700 dark:text-gray-300">
          <input v-model="form.lookForGrants" type="checkbox" class="rounded" :disabled="!canEdit" />
          Look for grants
        </label>
        <div>
          <label :for="notesId" class="block text-sm font-medium text-gray-700 dark:text-gray-300">Notes</label>
          <textarea
            :id="notesId"
            v-model="form.notes"
            rows="4"
            maxlength="2000"
            class="input mt-1"
            placeholder="Anything the team should know about this client"
            :disabled="!canEdit"
          ></textarea>
        </div>
        <p v-if="errorMessage" role="alert" class="text-sm text-red-600 dark:text-red-400">{{ errorMessage }}</p>
        <p v-if="!canEdit" class="text-sm text-gray-500 dark:text-gray-400">
          Only an admin or this client's owner or project lead can change its plan.
        </p>
        <p v-else-if="!isAdmin" class="text-xs text-gray-500 dark:text-gray-400">
          Only an admin can change the owner, project lead or pod.
        </p>
        <button v-if="canEdit" type="submit" class="btn-primary" :disabled="saving || !isDirty">
          Save team and notes
        </button>
      </form>
    </template>
  </SideTray>
</template>

<script setup>
import { computed, ref, useId, watch } from 'vue'
import { formatMonth, formatWholeDollars } from '../lib/format.js'
import { PLAN_COMPONENTS } from '../lib/revenue-plan.js'
import ComboBox from './ComboBox.vue'
import SideTray from './SideTray.vue'

const props = defineProps({
  row: { type: Object, default: null },
  entries: { type: Array, required: true },
  year: { type: Number, required: true },
  pods: { type: Array, required: true },
  users: { type: Array, required: true },
  usersById: { type: Map, required: true },
  isAdmin: { type: Boolean, required: true },
  canEdit: { type: Boolean, required: true },
  // Resolves once saved; throws with the server's message.
  onSave: { type: Function, required: true },
})

const emit = defineEmits(['close', 'add-estimate', 'open-estimate'])

const notesId = useId()
const form = ref({})
const initial = ref('')
const saving = ref(false)
const errorMessage = ref('')

const fieldsOf = (row) => ({
  ownerId: row?.ownerId ?? null,
  projectLeadId: row?.projectLeadId ?? null,
  pod: row?.pod ?? null,
  notes: row?.notes ?? '',
  lookForGrants: Boolean(row?.lookForGrants),
})

watch(
  () => props.row?.client,
  () => {
    form.value = fieldsOf(props.row)
    initial.value = JSON.stringify(form.value)
    errorMessage.value = ''
  },
  { immediate: true },
)

const isDirty = computed(() => props.canEdit && JSON.stringify(form.value) !== initial.value)

const subtitle = computed(() => {
  if (!props.row) return ''
  const owner = props.usersById.get(props.row.ownerId)?.name
  return [owner ? `Owner: ${owner}` : 'No owner', props.row.pod].filter(Boolean).join(' · ')
})

const breakdown = computed(() =>
  PLAN_COMPONENTS.map((component) => ({ ...component, amount: props.row?.types?.[component.component] || 0 })).filter(
    (component) => Math.abs(component.amount) >= 0.5,
  ),
)

const userOptions = computed(() => props.users.map((user) => ({ value: user.id, label: user.name })))
const podOptions = computed(() => props.pods.map((pod) => ({ value: pod, label: pod })))

async function save() {
  saving.value = true
  errorMessage.value = ''
  try {
    await props.onSave(props.row.client, form.value)
    initial.value = JSON.stringify(form.value)
  } catch (err) {
    errorMessage.value = err.message
  } finally {
    saving.value = false
  }
}
</script>
