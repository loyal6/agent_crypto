<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import * as echarts from 'echarts/core'
import { BarChart, PieChart } from 'echarts/charts'
import { GridComponent, LegendComponent, TooltipComponent } from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'
import type { ECharts, EChartsCoreOption } from 'echarts/core'

echarts.use([BarChart, PieChart, GridComponent, LegendComponent, TooltipComponent, CanvasRenderer])

const props = withDefaults(defineProps<{
  option: EChartsCoreOption
  height?: string
  empty?: boolean
  emptyText?: string
}>(), {
  height: '260px',
  empty: false,
  emptyText: '暂无数据'
})

const host = ref<HTMLDivElement | null>(null)
let chart: ECharts | null = null
let observer: ResizeObserver | null = null

function render(): void {
  if (!host.value || props.empty) return
  if (!chart) chart = echarts.init(host.value, undefined, { renderer: 'canvas' })
  chart.setOption(props.option, true)
}

onMounted(() => {
  render()
  if (host.value) {
    observer = new ResizeObserver(() => chart?.resize())
    observer.observe(host.value)
  }
})

watch(() => props.option, render, { deep: true })
watch(() => props.empty, (empty) => {
  if (!empty) render()
  else chart?.clear()
})

onBeforeUnmount(() => {
  observer?.disconnect()
  chart?.dispose()
  chart = null
})
</script>

<template>
  <div class="chart-wrap" :style="{ height }">
    <el-empty v-if="empty" :description="emptyText" :image-size="64" />
    <div v-show="!empty" ref="host" class="chart-host" />
  </div>
</template>

<style scoped>
.chart-wrap {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
}
.chart-host {
  width: 100%;
  height: 100%;
}
</style>
