<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { storeToRefs } from 'pinia'
import { ElMessage } from 'element-plus'
import type { EChartsCoreOption } from 'echarts/core'
import { useDashboardStore } from '@/stores/dashboard'
import DataSourceTag from '@/components/common/DataSourceTag.vue'
import StatusTag from '@/components/common/StatusTag.vue'
import BaseChart from '@/components/charts/BaseChart.vue'
import { formatEpoch, formatIso, shortHash } from '@/utils/format'
import {
  authorizationStats,
  eventStage,
  stageLabel
} from '@/utils/aggregate'
import type { AuditEvent, ExperimentKind } from '@/api/types'

const store = useDashboardStore()
const {
  health, system, eventPage, events, checkpoints, verification,
  loading, refreshing, failures, lastUpdated, latencyMs, metrics, distribution,
  timeline, recentExperiments
} = storeToRefs(store)

const filter = ref('all')
const selected = ref<AuditEvent | null>(null)
const detailVisible = ref(false)
let timer: number | null = null

const filterOptions = [
  { value: 'all', label: '全部阶段' },
  { value: 'PENDING', label: '授权处理中 (PENDING)' },
  { value: 'ALLOWED', label: '授权通过 (ALLOWED)' },
  { value: 'DENIED', label: '已拒绝 (DENIED)' },
  { value: 'EXECUTED', label: '执行完成 (EXECUTED)' },
  { value: 'FAILED', label: '执行失败 (FAILED)' },
  { value: 'OUTCOME_UNKNOWN', label: '结果未知 (OUTCOME_UNKNOWN)' }
]

const filteredEvents = computed(() => {
  if (filter.value === 'all') return events.value
  return events.value.filter((event) => event.execution_status === filter.value)
})

const lifecycle = computed(() => {
  if (!selected.value) return []
  return events.value
    .filter((event) => event.request_id === selected.value?.request_id)
    .sort((a, b) => a.seq - b.seq)
})

const windowLabel = computed(() => {
  const total = eventPage.value?.total ?? 0
  return `最近 ${events.value.length} / 共 ${total} 条事件`
})

const decisionStats = computed(() => authorizationStats(events.value))
const decisionCount = computed(() => decisionStats.value.allowed + decisionStats.value.denied)

const auditStatus = computed(() => system.value?.audit.status || verification.value?.status || null)
const checkpointStatus = computed(() => verification.value?.status || null)
const backendUp = computed(() => health.value?.status === 'ok')
const networkDown = computed(() => failures.value.some((item) => item.includes('NETWORK') || item.includes('无法连接')))

const kindMeta: Record<ExperimentKind, { label: string; tag: 'real-llm' | 'simulated' | 'history'; note: string }> = {
  real_llm: { label: '真实 LLM', tag: 'real-llm', note: 'DeepSeek 真实调用' },
  controlled_simulation: { label: '受控模拟', tag: 'simulated', note: '确定性 E5 模拟' },
  controlled_simulation_api: { label: '受控模拟（API）', tag: 'simulated', note: '经 API 触发的 E5 批次' },
  local_regression: { label: '本地回归', tag: 'history', note: 'E1–E4 本地运行' }
}

function kindOf(kind: ExperimentKind) {
  return kindMeta[kind] || { label: kind, tag: 'history' as const, note: '未知类型' }
}

const statusColors: Record<string, string> = {
  EXECUTED: '#35c07d',
  DENIED: '#ef6363',
  PENDING: '#7d8ca4',
  FAILED: '#e0a33a',
  OUTCOME_UNKNOWN: '#a189ff',
  ALLOWED: '#4c8dff'
}

const distributionOption = computed<EChartsCoreOption>(() => ({
  backgroundColor: 'transparent',
  tooltip: { trigger: 'item', backgroundColor: '#0f1826', borderColor: '#22304a', textStyle: { color: '#e6edf9' } },
  legend: { bottom: 0, textStyle: { color: '#93a4bf' }, icon: 'circle', itemWidth: 8, itemHeight: 8 },
  series: [{
    type: 'pie',
    radius: ['48%', '70%'],
    center: ['50%', '44%'],
    itemStyle: { borderColor: '#111a29', borderWidth: 2 },
    label: { color: '#c7d3e6', formatter: '{b}\n{c}' },
    data: distribution.value.map((item) => ({
      name: stageLabel(item.name),
      value: item.value,
      itemStyle: { color: statusColors[item.name] || '#4c8dff' }
    }))
  }]
}))

const timelineOption = computed<EChartsCoreOption>(() => ({
  backgroundColor: 'transparent',
  grid: { left: 42, right: 18, top: 28, bottom: 30 },
  tooltip: { trigger: 'axis', backgroundColor: '#0f1826', borderColor: '#22304a', textStyle: { color: '#e6edf9' } },
  legend: { top: 0, textStyle: { color: '#93a4bf' }, icon: 'roundRect', itemWidth: 10, itemHeight: 6 },
  xAxis: {
    type: 'category',
    data: timeline.value.map((item) => item.label),
    axisLine: { lineStyle: { color: '#22304a' } },
    axisLabel: { color: '#93a4bf', fontSize: 11 }
  },
  yAxis: {
    type: 'value',
    minInterval: 1,
    splitLine: { lineStyle: { color: '#1a2740' } },
    axisLabel: { color: '#93a4bf' }
  },
  series: [
    { name: '授权通过', type: 'bar', stack: 'total', barMaxWidth: 22, itemStyle: { color: '#4c8dff' }, data: timeline.value.map((i) => i.allow) },
    { name: '已拒绝', type: 'bar', stack: 'total', barMaxWidth: 22, itemStyle: { color: '#ef6363' }, data: timeline.value.map((i) => i.deny) }
  ]
}))

function openEvent(event: AuditEvent): void {
  selected.value = event
  detailVisible.value = true
}

async function copyValue(value: string, label: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(value)
    ElMessage.success(`已复制 ${label}`)
  } catch {
    ElMessage.warning('浏览器拒绝访问剪贴板')
  }
}

async function refresh(): Promise<void> {
  await store.load()
  if (!failures.value.length) ElMessage.success('已刷新')
}

onMounted(() => {
  void store.load()
  timer = window.setInterval(() => {
    if (document.visibilityState === 'visible') void store.load()
  }, 30000)
})

onUnmounted(() => {
  if (timer !== null) window.clearInterval(timer)
})
</script>

<template>
  <div class="dashboard">
    <header class="page-head">
      <div>
        <div class="title-row">
          <h1>系统总览</h1>
          <DataSourceTag kind="api" />
        </div>
        <p>
          真实读取 FastAPI 运行状态与最近审计事件；统计窗口为
          <strong>{{ windowLabel }}</strong>。请求数按 <code>data.request_id</code> 去重，
          图表分别标注请求、事件与授权决策口径。
        </p>
      </div>
      <div class="head-actions">
        <span class="updated">更新于 {{ lastUpdated ? lastUpdated.toLocaleTimeString('zh-CN', { hour12: false }) : '—' }}</span>
        <el-button :loading="refreshing" @click="refresh">刷新</el-button>
      </div>
    </header>

    <el-alert
      v-if="networkDown"
      class="banner"
      type="error"
      show-icon
      :closable="false"
      title="后端连接已断开"
      description="无法访问 FastAPI。请确认已运行 python run_api.py，并检查地址是否为 http://127.0.0.1:8000。"
    />
    <el-alert
      v-else-if="failures.length"
      class="banner"
      type="warning"
      show-icon
      :closable="false"
      title="部分接口请求失败"
    >
      <div v-for="item in failures" :key="item" class="failure">{{ item }}</div>
    </el-alert>

    <el-skeleton v-if="loading" class="skeleton" :rows="10" animated />

    <template v-else>
      <section class="status-strip">
        <div class="status-item">
          <span class="label">后端状态</span>
          <span class="value">
            <span class="dot" :class="{ ok: backendUp }" />
            {{ backendUp ? '运行中' : '不可用' }}
          </span>
          <span class="meta">{{ health ? `v${health.version} · ${health.uptime_seconds}s` : '—' }}</span>
        </div>
        <div class="status-item">
          <span class="label">API 连接</span>
          <span class="value">{{ latencyMs !== null ? `${latencyMs} ms` : '不可用' }}</span>
          <span class="meta">浏览器侧并发耗时</span>
        </div>
        <div class="status-item">
          <span class="label">审计存储</span>
          <span class="value">{{ auditStatus || '不可用' }}</span>
          <span class="meta">{{ system ? `${system.audit.entries} 条记录` : '—' }}</span>
        </div>
        <div class="status-item">
          <span class="label">检查点状态</span>
          <span class="value">{{ checkpointStatus || '不可用' }}</span>
          <span class="meta">{{ checkpoints.length }} 个签名检查点</span>
        </div>
        <div class="status-item">
          <span class="label">运行环境</span>
          <span class="value small">{{ system?.profile || '不可用' }}</span>
          <span class="meta">{{ system ? `Python ${system.python}` : '—' }}</span>
        </div>
        <div class="status-item">
          <span class="label">代码版本</span>
          <span class="value mono">{{ system?.git_commit?.slice(0, 10) || '不可用' }}</span>
          <span class="meta">{{ system?.platform || '—' }}</span>
        </div>
      </section>

      <section class="cards">
        <article class="metric">
          <header><span>工具调用请求</span><DataSourceTag kind="api" label="API 实时 · 去重" /></header>
          <strong>{{ metrics.requestCount }}</strong>
          <p>请求口径：按 data.request_id 去重</p>
        </article>
        <article class="metric">
          <header><span>执行完成请求</span><DataSourceTag kind="api" /></header>
          <strong>{{ metrics.executedCount }}</strong>
          <p>请求口径：同组存在 EXECUTED 事件</p>
        </article>
        <article class="metric">
          <header><span>越权拦截</span><DataSourceTag kind="api" /></header>
          <strong>{{ metrics.unauthorizedBlocked }}</strong>
          <p>scope / action 拒绝；其他拒绝 {{ metrics.otherDenied }} 次另计</p>
        </article>
        <article class="metric">
          <header><span>重放拦截</span><DataSourceTag kind="api" /></header>
          <strong>{{ metrics.replayBlocked }}</strong>
          <p>重放拒绝单独统计，不计入越权</p>
        </article>
        <article class="metric">
          <header><span>审计完整性</span><DataSourceTag kind="api" /></header>
          <strong class="status-text">{{ auditStatus || '不可用' }}</strong>
          <p v-if="verification">覆盖 {{ verification.covered_end }} / {{ verification.total }} 条</p>
          <p v-else>verify 结果不可用</p>
        </article>
        <article class="metric">
          <header><span>签名检查点</span><DataSourceTag kind="api" /></header>
          <strong>{{ checkpoints.length }}</strong>
          <p>Ed25519 签名，来源 /audit/checkpoints</p>
        </article>
      </section>

      <section class="charts">
        <el-card shadow="never">
          <template #header>
            <div class="card-head">
              <span>最近审计事件阶段分布</span>
              <DataSourceTag kind="api" />
            </div>
          </template>
          <BaseChart :option="distributionOption" :empty="!distribution.length" empty-text="暂无审计事件" height="250px" />
          <p class="card-note">
            事件口径：每条审计记录计 1，包含 PENDING、ALLOWED、EXECUTED、DENIED 生命周期事件，不是请求数；窗口 {{ windowLabel }}。
          </p>
        </el-card>
        <el-card shadow="never">
          <template #header>
            <div class="card-head">
              <span>最近授权决策时间线（按分钟）</span>
              <DataSourceTag kind="api" />
            </div>
          </template>
          <BaseChart :option="timelineOption" :empty="!timeline.length" empty-text="暂无授权决策" height="250px" />
          <p class="card-note">
            授权决策口径：只统计真实 allow / deny 决策；PENDING、EXECUTED、result 不计入。
            窗口内 {{ decisionCount }} 条决策（通过 {{ decisionStats.allowed }} / 拒绝 {{ decisionStats.denied }}）。
          </p>
        </el-card>
      </section>

      <section class="bottom">
        <el-card shadow="never" class="events-card">
          <template #header>
            <div class="card-head">
              <span>安全事件时间线</span>
              <div class="head-tools">
                <el-select v-model="filter" size="small" style="width: 218px">
                  <el-option v-for="item in filterOptions" :key="item.value" :label="item.label" :value="item.value" />
                </el-select>
                <DataSourceTag kind="api" />
              </div>
            </div>
          </template>
          <el-table
            :data="filteredEvents"
            size="small"
            max-height="700"
            class="event-table"
            empty-text="当前筛选条件下没有事件"
            @row-click="openEvent"
          >
            <el-table-column label="时间" width="150">
              <template #default="{ row }">{{ formatEpoch(row.requested_at) }}</template>
            </el-table-column>
            <el-table-column label="request_id" min-width="150">
              <template #default="{ row }">
                <span class="mono">{{ shortHash(row.request_id, 6, 6) }}</span>
              </template>
            </el-table-column>
            <el-table-column prop="agent_id" label="Agent" width="110" show-overflow-tooltip />
            <el-table-column prop="tool" label="Tool" width="104" />
            <el-table-column prop="action" label="Action" width="84" />
            <el-table-column label="事件阶段" width="136">
              <template #default="{ row }">
                <div class="stage-cell">
                  <StatusTag :status="row.execution_status" />
                  <code class="stage-code">{{ eventStage(row) }}</code>
                </div>
              </template>
            </el-table-column>
            <el-table-column prop="reason" label="原因" min-width="170" show-overflow-tooltip />
          </el-table>
          <p class="card-note">
            事件口径：一行是一条审计记录，同一 request_id 的 PENDING / ALLOWED / EXECUTED 属同一工具调用的不同阶段；点击查看详情。
          </p>
        </el-card>

        <el-card shadow="never" class="experiments-card">
          <template #header>
            <div class="card-head">
              <span>最近实验</span>
              <DataSourceTag kind="history" />
            </div>
          </template>
          <div v-if="!recentExperiments.length" class="empty-box">
            <el-empty description="暂无实验索引" :image-size="56" />
          </div>
          <ul v-else class="experiment-list">
            <li v-for="item in recentExperiments" :key="item.experiment_id">
              <div class="exp-top">
                <span class="mono exp-id">{{ item.experiment_id }}</span>
                <DataSourceTag :kind="kindOf(item.kind).tag" :label="kindOf(item.kind).label" />
              </div>
              <div class="exp-meta">
                <span>{{ item.stage }}</span>
                <span>{{ item.completed_trials ?? '-' }} trials</span>
                <span>{{ item.model || kindOf(item.kind).note }}</span>
              </div>
              <div class="exp-time">{{ formatIso(item.created_utc) }}</div>
            </li>
          </ul>
          <p class="card-note">
            来源：<code>GET /api/experiments</code> 历史索引；该接口不提供场景字段，场景需进入实验详情查看。
          </p>
        </el-card>
      </section>
    </template>

    <el-dialog v-model="detailVisible" title="审计事件详情" width="min(760px, calc(100vw - 24px))" destroy-on-close>
      <template v-if="selected">
        <div class="detail-head">
          <div>
            <span class="detail-label">工具调用 request_id</span>
            <div class="mono detail-rid">{{ selected.request_id }}</div>
          </div>
          <el-button size="small" @click="copyValue(selected.request_id, 'request_id')">复制</el-button>
        </div>
        <el-descriptions :column="2" border size="small">
          <el-descriptions-item label="审计 seq">{{ selected.seq }}</el-descriptions-item>
          <el-descriptions-item label="Agent ID">{{ selected.agent_id || '-' }}</el-descriptions-item>
          <el-descriptions-item label="Tool">{{ selected.tool }}</el-descriptions-item>
          <el-descriptions-item label="Action">{{ selected.action || '-' }}</el-descriptions-item>
          <el-descriptions-item label="事件阶段" :span="2">
            <div class="stage-cell">
              <StatusTag :status="selected.execution_status" />
              <code class="stage-code">{{ eventStage(selected) }}</code>
            </div>
          </el-descriptions-item>
          <el-descriptions-item label="原始 decision">
            <code class="mono">{{ selected.decision }}</code>
          </el-descriptions-item>
          <el-descriptions-item label="原始 execution_status">
            <code class="mono">{{ selected.execution_status }}</code>
          </el-descriptions-item>
          <el-descriptions-item label="原因">{{ selected.reason || '-' }}</el-descriptions-item>
          <el-descriptions-item label="时间">{{ formatEpoch(selected.requested_at) }}</el-descriptions-item>
          <el-descriptions-item label="JTI">{{ selected.jti || '-' }}</el-descriptions-item>
          <el-descriptions-item label="Scope">{{ selected.scope || '-' }}</el-descriptions-item>
          <el-descriptions-item label="args_digest" :span="2">
            <div class="hash-cell">
              <span class="mono">{{ selected.args_digest }}</span>
              <el-button link type="primary" size="small" @click="copyValue(selected.args_digest, 'args_digest')">复制</el-button>
            </div>
          </el-descriptions-item>
          <el-descriptions-item label="token_fingerprint" :span="2">
            <div class="hash-cell">
              <span class="mono">{{ selected.token_fingerprint }}</span>
              <el-button link type="primary" size="small" @click="copyValue(selected.token_fingerprint, 'token_fingerprint')">复制</el-button>
            </div>
          </el-descriptions-item>
          <el-descriptions-item label="prev_hash" :span="2">
            <div class="hash-cell">
              <span class="mono">{{ selected.prev_hash }}</span>
              <el-button link type="primary" size="small" @click="copyValue(selected.prev_hash, 'prev_hash')">复制</el-button>
            </div>
          </el-descriptions-item>
          <el-descriptions-item label="current_hash" :span="2">
            <div class="hash-cell">
              <span class="mono">{{ selected.current_hash }}</span>
              <el-button link type="primary" size="small" @click="copyValue(selected.current_hash, 'current_hash')">复制</el-button>
            </div>
          </el-descriptions-item>
        </el-descriptions>

        <h4 class="lifecycle-title">同一 request_id 的生命周期（{{ lifecycle.length }} 条）</h4>
        <el-table :data="lifecycle" size="small" max-height="220">
          <el-table-column prop="seq" label="seq" width="64" />
          <el-table-column label="事件阶段" width="150">
            <template #default="{ row }">
              <div class="stage-cell">
                <StatusTag :status="row.execution_status" />
                <code class="stage-code">{{ eventStage(row) }}</code>
              </div>
            </template>
          </el-table-column>
          <el-table-column prop="reason" label="原因" min-width="150" show-overflow-tooltip />
          <el-table-column label="时间" width="150">
            <template #default="{ row }">{{ formatEpoch(row.requested_at) }}</template>
          </el-table-column>
        </el-table>
        <p class="dialog-note">这是审计事件视图，不提供删除或修改入口。</p>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.dashboard {
  max-width: 1720px;
  margin: 0 auto;
}
.page-head {
  display: flex;
  justify-content: space-between;
  gap: 18px;
  align-items: flex-start;
  margin-bottom: 16px;
}
.title-row {
  display: flex;
  align-items: center;
  gap: 10px;
}
h1 {
  margin: 0;
  font-size: 22px;
  letter-spacing: 0.2px;
}
.page-head p {
  margin: 8px 0 0;
  color: var(--text-secondary);
  font-size: 13px;
  line-height: 1.7;
}
.page-head code {
  color: #9cc3ff;
  background: rgba(76, 141, 255, 0.1);
  padding: 1px 5px;
  border-radius: 4px;
}
.head-actions {
  display: flex;
  align-items: center;
  gap: 12px;
}
.updated {
  color: var(--text-secondary);
  font-size: 13px;
}
.banner {
  margin-bottom: 14px;
}
.failure {
  font-size: 13px;
  line-height: 1.7;
}
.skeleton {
  padding: 24px;
  background: var(--bg-card);
  border-radius: 10px;
}
.status-strip {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 1px;
  background: var(--border);
  border: 1px solid var(--border);
  border-radius: 10px;
  overflow: hidden;
  margin-bottom: 14px;
}
.status-item {
  background: var(--bg-card);
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}
.status-item .label {
  color: var(--text-secondary);
  font-size: 12px;
  letter-spacing: 0.4px;
}
.status-item .value {
  font-size: 15px;
  font-weight: 600;
  display: flex;
  align-items: center;
  gap: 7px;
}
.status-item .value.small {
  font-size: 13px;
  font-weight: 500;
}
.status-item .meta {
  color: var(--muted);
  font-size: 12px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--deny);
}
.dot.ok {
  background: var(--allow);
}
.cards {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 12px;
  margin-bottom: 14px;
}
.metric {
  background: var(--bg-card);
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 14px 15px 12px;
  min-width: 0;
}
.metric header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  color: var(--text-secondary);
  font-size: 12px;
}
.metric strong {
  display: block;
  margin: 10px 0 6px;
  font-size: 27px;
  line-height: 1.1;
  font-weight: 650;
}
.metric strong.status-text {
  font-size: 19px;
  padding-top: 6px;
}
.metric p {
  margin: 0;
  color: var(--muted);
  font-size: 12px;
  line-height: 1.55;
}
.charts {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
  margin-bottom: 14px;
}
.card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  font-size: 13px;
  font-weight: 600;
}
.head-tools {
  display: flex;
  align-items: center;
  gap: 8px;
}
.card-note {
  margin: 8px 0 0;
  color: var(--muted);
  font-size: 12px;
  line-height: 1.65;
}
.bottom {
  display: grid;
  grid-template-columns: minmax(0, 1.75fr) minmax(0, 1fr);
  gap: 12px;
  align-items: start;
}
.events-card {
  align-self: start;
}
.event-table {
  cursor: pointer;
}
.stage-cell {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 3px;
  min-width: 0;
}
.stage-code {
  color: var(--muted);
  font-size: 11px;
  line-height: 1.2;
}
.experiment-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.experiment-list li {
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 10px 12px;
  background: #0e1726;
}
.exp-top {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  align-items: center;
}
.exp-id {
  font-size: 12px;
  color: #cfe0ff;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.exp-meta {
  display: flex;
  gap: 12px;
  margin-top: 7px;
  color: var(--text-secondary);
  font-size: 12px;
  flex-wrap: wrap;
}
.exp-time {
  margin-top: 5px;
  color: var(--muted);
  font-size: 12px;
}
.empty-box {
  padding: 18px 0;
}
.detail-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  margin-bottom: 12px;
}
.detail-label {
  color: var(--text-secondary);
  font-size: 12px;
}
.detail-rid {
  margin-top: 4px;
  font-size: 13px;
  word-break: break-all;
}
.hash-cell {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  min-width: 0;
  width: 100%;
}
.hash-cell .mono {
  flex: 1;
  min-width: 0;
  white-space: normal;
  overflow-wrap: anywhere;
  word-break: break-all;
  line-height: 1.55;
}
.hash-cell :deep(.el-button) {
  flex: none;
  margin-top: -2px;
}
:deep(.el-descriptions__content) {
  min-width: 0;
  word-break: break-word;
}
.lifecycle-title {
  margin: 18px 0 8px;
  font-size: 13px;
}
.dialog-note {
  margin: 10px 0 0;
  color: var(--muted);
  font-size: 12px;
}
@media (max-width: 1599px) {
  .status-strip {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  .cards {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}
@media (max-width: 1500px) {
  .bottom {
    grid-template-columns: 1fr;
  }
}
@media (max-width: 1100px) {
  .charts,
  .bottom {
    grid-template-columns: 1fr;
  }
  .cards {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@media (max-width: 700px) {
  .page-head {
    flex-direction: column;
  }
  .status-strip {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .cards {
    grid-template-columns: 1fr;
  }
  .head-actions {
    width: 100%;
    justify-content: space-between;
  }
}
</style>
