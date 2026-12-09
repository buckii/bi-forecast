<script setup>
import { onMounted } from 'vue'
import { formatDateTime } from '../lib/format.js'
import { useAiTools } from '../composables/useAiTools.js'
import { useToast } from '../composables/useToast'
import SkeletonBar from './SkeletonBar.vue'

const { serverUrl, tools, loadError, confirmingId, removingId, load, copyUrl, disconnect } = useAiTools(useToast())

onMounted(load)
</script>

<template>
  <section class="card" aria-labelledby="ai-tools-heading">
    <h2 id="ai-tools-heading" class="text-lg font-semibold text-gray-900 dark:text-gray-100">AI Tools</h2>
    <p class="text-sm text-gray-500 dark:text-gray-400 mt-1">
      Let an AI tool such as Claude read revenue by client and by year. It can only read, and what it reads goes to that
      tool.
    </p>

    <p v-if="loadError" class="mt-4 text-sm text-red-600 dark:text-red-400" role="alert">{{ loadError }}</p>
    <div v-else-if="!tools" class="mt-4 space-y-3" role="status" aria-busy="true">
      <span class="sr-only">Loading AI tools…</span>
      <SkeletonBar class="w-1/3" />
      <SkeletonBar class="w-full !h-10" />
      <SkeletonBar class="w-2/3" />
    </div>
    <template v-else>
      <label for="ai-tools-url" class="block mt-4 text-sm font-medium text-gray-700 dark:text-gray-300">
        Server address
      </label>
      <div class="mt-1 flex gap-2">
        <input id="ai-tools-url" type="text" readonly :value="serverUrl" class="input min-w-0 flex-1" />
        <button type="button" class="btn-secondary min-h-[44px] shrink-0" @click="copyUrl">Copy</button>
      </div>
      <p class="mt-1 text-sm text-gray-500 dark:text-gray-400">
        In the AI tool, add a custom connector with this address. It sends you here to approve it.
      </p>

      <ul v-if="tools.length" class="mt-4 divide-y divide-gray-200 dark:divide-gray-700">
        <li v-for="tool in tools" :key="tool.id" class="py-3 flex flex-wrap items-center justify-between gap-2">
          <div class="min-w-0">
            <p class="font-medium text-gray-900 dark:text-gray-100 break-words">{{ tool.clientName }}</p>
            <p class="text-sm text-gray-500 dark:text-gray-400">
              Connected {{ formatDateTime(tool.connectedAt) }},
              {{ tool.lastUsedAt ? `last read ${formatDateTime(tool.lastUsedAt)}` : 'not used yet' }}
            </p>
          </div>
          <div v-if="confirmingId === tool.id" class="flex gap-2">
            <button
              type="button"
              class="btn-primary min-h-[44px] bg-red-600 hover:bg-red-700 focus:ring-red-500"
              :disabled="removingId === tool.id"
              @click="disconnect(tool)"
            >
              {{ removingId === tool.id ? 'Disconnecting…' : 'Yes, disconnect' }}
            </button>
            <button type="button" class="btn-secondary min-h-[44px]" @click="confirmingId = null">Keep</button>
          </div>
          <button
            v-else
            type="button"
            class="btn-secondary min-h-[44px]"
            :aria-label="`Disconnect ${tool.clientName}`"
            @click="confirmingId = tool.id"
          >
            Disconnect
          </button>
        </li>
      </ul>
      <p v-else class="mt-4 text-sm text-gray-500 dark:text-gray-400">No AI tool is connected.</p>
    </template>
  </section>
</template>
