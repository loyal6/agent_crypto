<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import * as echarts from 'echarts/core'
import { BarChart, PieChart } from 'echarts/charts'
import { GridComponent, LegendComponent, TooltipComponent } from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'
import type { ECharts, EChartsCoreOption } from 'echarts/core'
import { useTheme } from '@/composables/useTheme'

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

const { isDark } = useTheme()

const DARK_TEXT: Record<string, string> = {
  '#0f172a': '#e6edf9',
  '#1f2937': '#dbe5f3',
  '#334155': '#cbd6e6',
  '#475569': '#a9b8cc',
  '#64748b': '#94a3b8',
  '#94a3b8': '#3b4a61',
  '#ffffff': '#0f1826',
  '#fff': '#0f1826',
  '#f8fafc': '#16233a',
  '#e2e8f0': '#22304a'
}

function darkColor(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback
  return DARK_TEXT[value.toLowerCase()] ?? value
}

function clone(node: unknown): any {
  if (Array.isArray(node)) return node.map(clone)
  if (node && typeof node === 'object') {
    const out: Record<string, unknown> = {}
    for (const key of Object.keys(node as Record<string, unknown>)) {
      out[key] = clone((node as Record<string, unknown>)[key])
    }
    return out
  }
  return node
}

function paintAxis(axis: any): void {
  if (!axis) return
  axis.axisLabel = { ...(axis.axisLabel ?? {}), color: darkColor(axis.axisLabel?.color, '#cbd6e6') }
  axis.nameTextStyle = { ...(axis.nameTextStyle ?? {}), color: darkColor(axis.nameTextStyle?.color, '#a9b8cc') }
  axis.axisLine = {
    ...(axis.axisLine ?? {}),
    lineStyle: { ...(axis.axisLine?.lineStyle ?? {}), color: darkColor(axis.axisLine?.lineStyle?.color, '#3b4a61') }
  }
  axis.splitLine = {
    ...(axis.splitLine ?? {}),
    lineStyle: { ...(axis.splitLine?.lineStyle ?? {}), color: '#22304a' }
  }
}

function themedOption(option: EChartsCoreOption): EChartsCoreOption {
  if (!isDark.value) return option
  const next = clone(option)
  if (next.textStyle) next.textStyle.color = darkColor(next.textStyle.color, '#e6edf9')
  if (next.title) {
    next.title.textStyle = { ...(next.title.textStyle ?? {}), color: darkColor(next.title.textStyle?.color, '#e6edf9') }
    if (next.title.subtextStyle) {
      next.title.subtextStyle = {
        ...next.title.subtextStyle,
        color: darkColor(next.title.subtextStyle.color, '#a9b8cc')
      }
    }
  }
  if (next.legend) {
    const legends = Array.isArray(next.legend) ? next.legend : [next.legend]
    for (const legend of legends) {
      legend.textStyle = { ...(legend.textStyle ?? {}), color: darkColor(legend.textStyle?.color, '#cbd6e6') }
    }
  }
  if (next.tooltip) {
    next.tooltip.backgroundColor = darkColor(next.tooltip.backgroundColor, '#0f1826')
    next.tooltip.borderColor = darkColor(next.tooltip.borderColor, '#3b4a61')
    next.tooltip.textStyle = { ...(next.tooltip.textStyle ?? {}), color: darkColor(next.tooltip.textStyle?.color, '#e6edf9') }
  }
  for (const key of ['xAxis', 'yAxis'] as const) {
    const axis = next[key]
    if (!axis) continue
    if (Array.isArray(axis)) axis.forEach(paintAxis)
    else paintAxis(axis)
  }
  const series = Array.isArray(next.series) ? next.series : next.series ? [next.series] : []
  for (const item of series) {
    if (item.label && typeof item.label === 'object') {
      item.label.color = darkColor(item.label.color, '#e6edf9')
    }
    if (item.labelLine?.lineStyle) {
      item.labelLine.lineStyle.color = darkColor(item.labelLine.lineStyle.color, '#3b4a61')
    }
    if (item.axisLabel) {
      item.axisLabel.color = darkColor(item.axisLabel.color, '#cbd6e6')
    }
  }
  return next
}

function render(): void {
  if (!host.value || props.empty) return
  if (!chart) chart = echarts.init(host.value, undefined, { renderer: 'canvas' })
  chart.setOption(themedOption(props.option), true)
}

onMounted(() => {
  render()
  if (host.value) {
    observer = new ResizeObserver(() => chart?.resize())
    observer.observe(host.value)
  }
  window.addEventListener('asl:print-mode', render)
})

watch(() => props.option, render, { deep: true })
watch(isDark, () => render())
watch(() => props.empty, (empty) => {
  if (!empty) render()
  else chart?.clear()
})

onBeforeUnmount(() => {
  observer?.disconnect()
  window.removeEventListener('asl:print-mode', render)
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
