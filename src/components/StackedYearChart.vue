<template>
  <div class="card">
    <h2 class="text-lg font-semibold text-gray-900 dark:text-gray-100 mb-3">{{ title }}</h2>
    <div class="relative h-72">
      <canvas ref="canvas" role="img" :aria-label="`${title} by year. The summary table above has the same numbers.`">
      </canvas>
    </div>
  </div>
</template>

<script setup>
import { Chart, registerables } from 'chart.js'
import { onMounted, onUnmounted, ref, watch } from 'vue'
import { isDarkModeGlobal } from '../composables/useDarkMode'
import { formatCurrency } from '../lib/format.js'

Chart.register(...registerables)

const props = defineProps({
  title: { type: String, required: true },
  years: { type: Array, required: true },
  // Each series is { label, color, values }, with one value per year and null for a year not loaded.
  series: { type: Array, required: true },
})

const canvas = ref(null)
let chart = null

const textColor = () => (isDarkModeGlobal.value ? '#ffffff' : '#374151')
const gridColor = () => (isDarkModeGlobal.value ? '#374151' : '#e5e7eb')

function datasets() {
  return props.series.map((series) => ({
    label: series.label,
    data: series.values,
    backgroundColor: series.color,
    stack: 'year',
  }))
}

function render() {
  if (!canvas.value) return
  chart?.destroy()
  chart = new Chart(canvas.value.getContext('2d'), {
    type: 'bar',
    data: { labels: props.years.map(String), datasets: datasets() },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index' },
      scales: {
        x: { stacked: true, grid: { display: false }, ticks: { color: textColor() } },
        y: {
          stacked: true,
          grid: { color: gridColor() },
          ticks: { color: textColor(), callback: (value) => formatCurrency(value) },
        },
      },
      plugins: {
        legend: { position: 'bottom', labels: { usePointStyle: true, color: textColor() } },
        tooltip: {
          callbacks: { label: (context) => `${context.dataset.label}: ${formatCurrency(context.raw)}` },
        },
      },
    },
  })
}

onMounted(render)
onUnmounted(() => chart?.destroy())
watch(() => [props.years, props.series], render, { deep: true })
watch(isDarkModeGlobal, render)
</script>
