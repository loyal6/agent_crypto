<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { storeToRefs } from 'pinia'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import type { EChartsCoreOption } from 'echarts/core'
import { useDashboardStore } from '@/stores/dashboard'
import DataSourceTag from '@/components/common/DataSourceTag.vue'
import StatusTag from '@/components/common/StatusTag.vue'
import PrintDataTable from '@/components/common/PrintDataTable.vue'
import BaseChart from '@/components/charts/BaseChart.vue'
import { formatEpoch, formatIso, shortHash } from '@/utils/format'
import { APP_COMMIT } from '@/utils/build'
import { describeIntegrity } from '@/utils/integrity'
import {
  authorizationStats,
  eventStage,
  stageLabel
} from '@/utils/aggregate'
import type { AuditEvent, ExperimentKind } from '@/api/types'

const router = useRouter()
const appCommit = APP_COMMIT
const store = useDashboardStore()
const {
  health, system, eventPage, events, checkpoints, verification,
  loading, refreshing, sealing, sealError, failures, lastUpdated, latencyMs,
  metrics, distribution, timeline, flow, recentExperiments
} = storeToRefs(store)

const filter = ref('all')
const selected = ref<AuditEvent | null>(null)
const detailVisible = ref(false)
let timer: number | null = null

const filterOptions = [
  { value: 'all', label: '全部阶段' },
  { value: 'PENDING', label: '授权处理中 (PENDING)' },
  { value: 'ALLOWED', label: '授权通过 (ALLOWED)' },
  { value: 'DENIED', label: '授权拒绝 (DENIED)' },
  { value: 'EXECUTED', label: '执行完成 (EXECUTED)' },
  { value: 'FAILED', label: '执行失败 (FAILED)' },
  { value: 'OUTCOME_UNKNOWN', label: '结果未知 (OUTCOME_UNKNOWN)' }
]

const filteredEvents = computed(() => {
  if (filter.value === 'all') return events.value
  return events.value.filter((event) => event.execution_status === filter.value)
})

const printEventRows = computed(() =>
  filteredEvents.value.map((event) => ({
    time: formatEpoch(event.requested_at),
    request: shortHash(event.request_id, 6, 6),
    agent: event.agent_id ?? '—',
    tool: event.tool,
    action: event.action ?? '—',
    stage: `${stageLabel(event.execution_status)} / ${eventStage(event)}`,
    reason: event.reason ?? '—'
  }))
)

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

const backendUp = computed(() => health.value?.status === 'ok')
const networkDown = computed(() => failures.value.some((item) => item.includes('NETWORK') || item.includes('无法连接')))

const uncovered = computed(() => {
  const result = verification.value
  if (!result) return 0
  return Math.max(0, result.total - result.covered_end)
})

/** Only the documented tail-coverage state is described as "待封存"; other states stay literal. */
const integrity = computed(() => describeIntegrity(verification.value))

const flowNodes = computed(() => {
  const current = flow.value
  const gateway = !current
    ? { text: '等待验证', tone: 'idle' }
    : current.gateway === 'pass'
      ? { text: '授权通过', tone: 'ok' }
      : current.gateway === 'deny'
        ? { text: '拒绝', tone: 'deny' }
        : { text: '验证中', tone: 'idle' }
  const tool = !current
    ? { text: '等待执行', tone: 'idle' }
    : current.tool === 'executed'
      ? { text: '执行成功', tone: 'ok' }
      : current.tool === 'failed'
        ? { text: '执行失败', tone: 'warn' }
        : current.tool === 'unknown'
          ? { text: '结果未知', tone: 'warn' }
          : current.tool === 'blocked'
            ? { text: '未执行', tone: 'deny' }
            : { text: '等待执行', tone: 'idle' }
  const audit = !current
    ? { text: '等待记录', tone: 'idle' }
    : { text: '已记录', tone: 'ok' }
  return [
    { key: 'agent', title: 'Agent', desc: '发起工具调用请求', state: current ? '已请求' : '待发起', tone: current ? 'ok' : 'idle' },
    { key: 'gateway', title: 'Gateway', desc: '验证密码学授权并执行权限检查', state: gateway.text, tone: gateway.tone },
    { key: 'tool', title: 'Tool', desc: '执行获准的工具操作', state: tool.text, tone: tool.tone },
    { key: 'audit', title: 'Audit', desc: '记录调用过程并提供完整性验证', state: audit.text, tone: audit.tone }
  ]
})

const flowSummary = computed(() => {
  const current = flow.value
  if (!current) return '当前窗口没有真实请求；下方为静态流程。'
  if (current.gateway === 'deny') return `最近一次 request ${shortHash(current.requestId, 6, 6)}：Gateway 拒绝，Tool 未执行，Audit 已记录拒绝。`
  if (current.tool === 'failed') return `最近一次 request ${shortHash(current.requestId, 6, 6)}：Gateway 通过，Tool 执行失败，Audit 已记录 FAILED。`
  if (current.tool === 'unknown') return `最近一次 request ${shortHash(current.requestId, 6, 6)}：执行结果未知，Audit 已记录 OUTCOME_UNKNOWN。`
  if (current.gateway === 'pass') return `最近一次 request ${shortHash(current.requestId, 6, 6)}：Gateway 通过，Tool 已执行，Audit 已记录。`
  return `最近一次 request ${shortHash(current.requestId, 6, 6)}：授权处理中。`
})

const denyChips = computed(() => {
  const breakdown = metrics.value.denyBreakdown
  const items = [
    { key: 'scope', label: 'Scope 越权', value: breakdown.scope },
    { key: 'action', label: 'Action 越权', value: breakdown.action },
    { key: 'tool', label: '未授权工具', value: breakdown.tool },
    { key: 'replay', label: '重放', value: breakdown.replay },
    { key: 'signature', label: '签名无效', value: breakdown.signature },
    { key: 'other', label: '其他', value: breakdown.expired + breakdown.audit + breakdown.other }
  ]
  return items
})

const denySum = computed(() => denyChips.value.reduce((total, item) => total + item.value, 0))

function openDemo(kind: 'allow' | 'deny'): void {
  void router.push({ name: 'authorization', query: { preset: kind } })
}

function openAudit(): void {
  void router.push({ name: 'audit' })
}

async function sealTail(): Promise<void> {
  try {
    const result = await store.sealTail()
    if (result.status === 'VERIFIED') {
      ElMessage.success(`已封存至 seq ${result.covered_end}，完整性验证通过`)
    } else {
      ElMessage.warning(`封存完成，但后端状态仍为 ${result.status}；请检查未覆盖原因`)
    }
  } catch {
    ElMessage.error(sealError.value || '封存失败，已保留原审计状态')
  }
}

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
  EXECUTED: '#0f6b46',
  DENIED: '#b91c1c',
  PENDING: '#475569',
  FAILED: '#92400e',
  OUTCOME_UNKNOWN: '#6d28d9',
  ALLOWED: '#1d4ed8'
}

const distributionOption = computed<EChartsCoreOption>(() => ({
  backgroundColor: 'transparent',
  tooltip: { trigger: 'item', backgroundColor: '#ffffff', borderColor: '#94a3b8', textStyle: { color: '#0f172a', fontSize: 14 } },
  legend: { bottom: 0, textStyle: { color: '#334155', fontSize: 13 }, icon: 'circle', itemWidth: 9, itemHeight: 9 },
  series: [{
    type: 'pie',
    radius: ['48%', '70%'],
    center: ['50%', '44%'],
    itemStyle: { borderColor: '#ffffff', borderWidth: 2 },
    label: { color: '#1f2937', fontSize: 13, formatter: '{b}\n{c}' },
    data: distribution.value.map((item) => ({
      name: stageLabel(item.name),
      value: item.value,
      itemStyle: { color: statusColors[item.name] || '#1d4ed8' }
    }))
  }]
}))

const timelineOption = computed<EChartsCoreOption>(() => ({
  backgroundColor: 'transparent',
  grid: { left: 48, right: 20, top: 32, bottom: 34 },
  tooltip: { trigger: 'axis', backgroundColor: '#ffffff', borderColor: '#94a3b8', textStyle: { color: '#0f172a', fontSize: 14 } },
  legend: { top: 0, textStyle: { color: '#334155', fontSize: 13 }, icon: 'roundRect', itemWidth: 11, itemHeight: 7 },
  xAxis: {
    type: 'category',
    data: timeline.value.map((item) => item.label),
    axisLine: { lineStyle: { color: '#64748b' } },
    axisLabel: { color: '#334155', fontSize: 13 }
  },
  yAxis: {
    type: 'value',
    minInterval: 1,
    splitLine: { lineStyle: { color: '#d5dee9' } },
    axisLabel: { color: '#334155', fontSize: 13 }
  },
  series: [
    { name: '授权通过', type: 'bar', stack: 'total', barMaxWidth: 24, itemStyle: { color: '#1d4ed8' }, data: timeline.value.map((i) => i.allow) },
    { name: '授权拒绝', type: 'bar', stack: 'total', barMaxWidth: 24, itemStyle: { color: '#b91c1c' }, data: timeline.value.map((i) => i.deny) }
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
          实时查看系统状态、授权决策与最近审计事件。统计窗口：
          <strong>{{ windowLabel }}</strong>。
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
      description="请确认 FastAPI 已运行，且地址为 http://127.0.0.1:8000。"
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
          <span class="label">审计完整性</span>
          <span class="value" :class="`tone-${integrity.tone}`">{{ integrity.label }}</span>
          <span class="meta">{{ system ? `${system.audit.entries} 条记录` : '—' }}</span>
        </div>
        <div class="status-item">
          <span class="label">签名检查点</span>
          <span class="value">{{ checkpoints.length }}</span>
          <span class="meta">Ed25519 签名锚点</span>
        </div>
        <div class="status-item">
          <span class="label">运行环境</span>
          <span class="value small">{{ system?.profile || '不可用' }}</span>
          <span class="meta">{{ system ? `Python ${system.python}` : '—' }}</span>
        </div>
        <div class="status-item">
          <span class="label">后端版本</span>
          <span class="value mono">{{ system?.git_commit?.slice(0, 7) || '未知' }}</span>
          <span class="meta">前端 {{ appCommit }}</span>
        </div>
      </section>

      <section class="flow-panel">
        <header class="flow-head">
          <div>
            <span class="flow-kicker">CALL PATH · 最近一次请求</span>
            <h2>Agent → Gateway → Tool → Audit</h2>
          </div>
          <div class="flow-actions">
            <el-button size="small" @click="openDemo('allow')">演示放行</el-button>
            <el-button size="small" @click="openDemo('deny')">演示拒绝</el-button>
            <el-button size="small" type="primary" plain @click="openAudit">查看审计</el-button>
          </div>
        </header>
        <div class="flow-track">
          <template v-for="(node, index) in flowNodes" :key="node.key">
            <div class="flow-node" :class="`tone-${node.tone}`">
              <span class="flow-index">0{{ index + 1 }}</span>
              <strong>{{ node.title }}</strong>
              <p>{{ node.desc }}</p>
              <span class="flow-state">{{ node.state }}</span>
            </div>
            <span v-if="index < flowNodes.length - 1" class="flow-arrow">→</span>
          </template>
        </div>
        <p class="flow-summary">{{ flowSummary }}</p>
      </section>

      <section class="cards">
        <article class="metric">
          <header><span>工具调用请求</span><DataSourceTag kind="api" /></header>
          <strong>{{ metrics.requestCount }}</strong>
        </article>
        <article class="metric">
          <header><span>执行完成请求</span><DataSourceTag kind="api" /></header>
          <strong>{{ metrics.executedCount }}</strong>
        </article>
        <article class="metric">
          <header><span>越权拦截</span><DataSourceTag kind="api" /></header>
          <strong>{{ metrics.unauthorizedBlocked }}</strong>
          <p>Scope + Action + 未授权工具</p>
        </article>
        <article class="metric">
          <header><span>重放拦截</span><DataSourceTag kind="api" /></header>
          <strong>{{ metrics.replayBlocked }}</strong>
        </article>
        <article class="metric">
          <header><span>签名无效</span><DataSourceTag kind="api" /></header>
          <strong>{{ metrics.signatureBlocked }}</strong>
        </article>
        <article class="metric integrity" :class="`tone-${integrity.tone}`">
          <header><span>审计完整性</span><DataSourceTag kind="api" /></header>
          <strong class="status-text">{{ integrity.label }}</strong>
          <p>{{ integrity.detail }}</p>
          <el-button
            v-if="integrity.tail"
            size="small"
            type="warning"
            plain
            :loading="sealing"
            @click="sealTail"
          >
            封存剩余 {{ uncovered }} 条
          </el-button>
        </article>
      </section>

      <section class="deny-strip">
        <div class="deny-total">
          <span>拒绝决策</span>
          <strong>{{ decisionStats.denied }}</strong>
        </div>
        <div class="deny-chips">
          <span
            v-for="chip in denyChips"
            :key="chip.key"
            class="deny-chip"
            :class="{ zero: chip.value === 0 }"
          >
            {{ chip.label }} <b>{{ chip.value }}</b>
          </span>
        </div>
        <div class="deny-check" :class="{ ok: denySum === decisionStats.denied }">
          {{ denySum }} / {{ decisionStats.denied }} 已归类
        </div>
      </section>
      <p class="section-note">
        请求按 request_id 去重；越权拦截 = Scope + Action + 未授权工具，重放与签名无效单独计数，
        分类合计与拒绝决策一致。窗口按事件数截断，边界请求可能只显示部分生命周期。
      </p>

      <section class="charts">
        <el-card shadow="never">
          <template #header>
            <div class="card-head">
              <span>最近审计事件阶段分布</span>
              <DataSourceTag kind="api" />
            </div>
          </template>
          <BaseChart :option="distributionOption" :empty="!distribution.length" empty-text="暂无审计事件" height="250px" />
          <p class="card-note">每条审计记录计 1；同一请求可能包含多个阶段。</p>
        </el-card>
        <el-card shadow="never">
          <template #header>
            <div class="card-head">
              <span>最近授权决策时间线（按分钟）</span>
              <DataSourceTag kind="api" />
            </div>
          </template>
          <BaseChart :option="timelineOption" :empty="!timeline.length" empty-text="暂无授权决策" height="250px" />
          <p class="card-note">仅统计真实 allow / deny 决策；窗口内 {{ decisionCount }} 条。</p>
        </el-card>
      </section>

      <section class="bottom">
        <el-card shadow="never" class="events-card print-hide">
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
          <p class="card-note">点击任一行查看同一 request_id 的完整生命周期。</p>
        </el-card>

        <PrintDataTable
          title="安全事件时间线"
          :meta="`统计窗口：${windowLabel}；按时间倒序。`"
          :columns="[
            { key: 'time', label: '时间', width: '15%' },
            { key: 'request', label: 'request_id', width: '14%' },
            { key: 'agent', label: 'Agent', width: '12%' },
            { key: 'tool', label: 'Tool', width: '11%' },
            { key: 'action', label: 'Action', width: '8%' },
            { key: 'stage', label: '事件阶段', width: '18%' },
            { key: 'reason', label: '原因', width: '22%' }
          ]"
          :rows="printEventRows"
          :total="filteredEvents.length"
        />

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
          <p class="card-note print-hide">来自 /api/experiments 历史索引。</p>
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
        <p class="dialog-note">审计事件为只读视图。</p>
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
  font-size: 25px;
  letter-spacing: 0.2px;
}
.page-head p {
  margin: 8px 0 0;
  color: var(--text-secondary);
  font-size: 15px;
  line-height: 1.7;
}
.page-head code {
  color: #114088;
  background: rgba(238, 242, 249, 0.14);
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
  font-size: 15px;
}
.banner {
  margin-bottom: 14px;
}
.failure {
  font-size: 15px;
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
  font-size: 14px;
  letter-spacing: 0.4px;
}
.status-item .value {
  font-size: 17px;
  font-weight: 600;
  display: flex;
  align-items: center;
  gap: 7px;
}
.status-item .value.small {
  font-size: 15px;
  font-weight: 500;
}
.status-item .meta {
  color: var(--muted);
  font-size: 14px;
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
.status-item .value.tone-ok { color: #197348; }
.status-item .value.tone-warn { color: #7f5310; }
.status-item .value.tone-danger { color: #871111; }
.flow-panel {
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--bg-card);
  padding: 14px 16px 12px;
  margin-bottom: 14px;
}
.flow-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}
.flow-kicker {
  color: var(--muted);
  font-size: 12px;
  letter-spacing: 0.14em;
}
.flow-head h2 {
  margin: 3px 0 0;
  font-size: 17px;
  letter-spacing: 0.2px;
}
.flow-actions {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.flow-track {
  display: flex;
  align-items: stretch;
  gap: 8px;
  margin-top: 12px;
}
.flow-node {
  flex: 1 1 0;
  min-width: 0;
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 9px 11px;
  background: #e5ebf5;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.flow-node strong {
  font-size: 15px;
}
.flow-node p {
  margin: 0;
  color: var(--muted);
  font-size: 13px;
  line-height: 1.45;
}
.flow-index {
  color: #303c4d;
  font-size: 12px;
  letter-spacing: 0.08em;
}
.flow-state {
  margin-top: 4px;
  align-self: flex-start;
  border-radius: 999px;
  padding: 1px 8px;
  font-size: 12px;
  border: 1px solid var(--border);
  color: var(--text-secondary);
}
.flow-node.tone-ok { border-color: rgba(122, 218, 172, 0.48); }
.flow-node.tone-ok .flow-state { color: #207248; border-color: rgba(122, 218, 172, 0.48); background: rgba(235, 248, 242, 0.11); }
.flow-node.tone-deny { border-color: rgba(225, 125, 125, 0.48); }
.flow-node.tone-deny .flow-state { color: #8b1111; border-color: rgba(225, 125, 125, 0.48); background: rgba(249, 238, 238, 0.14); }
.flow-node.tone-warn { border-color: rgba(224, 186, 121, 0.48); }
.flow-node.tone-warn .flow-state { color: #7f5310; border-color: rgba(224, 186, 121, 0.48); background: rgba(248, 244, 236, 0.11); }
.flow-arrow {
  align-self: center;
  color: #303c4d;
  font-size: 16px;
}
.flow-summary {
  margin: 10px 0 0;
  color: var(--text-secondary);
  font-size: 14px;
}
.deny-strip {
  display: flex;
  align-items: center;
  gap: 14px;
  flex-wrap: wrap;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--bg-card);
  padding: 10px 14px;
  margin-bottom: 8px;
}
.deny-total {
  display: flex;
  align-items: baseline;
  gap: 8px;
  color: var(--text-secondary);
  font-size: 14px;
}
.deny-total strong {
  font-size: 25px;
  color: #871111;
  font-variant-numeric: tabular-nums;
}
.deny-chips {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
  flex: 1;
}
.deny-chip {
  border: 1px solid var(--border);
  border-radius: 999px;
  padding: 2px 9px;
  font-size: 13px;
  color: var(--text-secondary);
}
.deny-chip b {
  color: #204484;
  font-variant-numeric: tabular-nums;
}
.deny-chip.zero {
  opacity: 0.55;
}
.deny-check {
  color: #7f5310;
  font-size: 13px;
}
.deny-check.ok {
  color: #207248;
}
.metric.tone-ok strong.status-text { color: #197348; }
.metric.tone-warn strong.status-text { color: #7f5310; }
.metric.tone-danger strong.status-text { color: #871111; }
.metric :deep(.el-button) {
  margin-top: 8px;
}
.cards {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 12px;
  margin-bottom: 8px;
}
.section-note {
  margin: 0 2px 14px;
  color: var(--muted);
  font-size: 14px;
  line-height: 1.6;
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
  font-size: 14px;
}
.metric strong {
  display: block;
  margin: 10px 0 6px;
  font-size: 31px;
  line-height: 1.1;
  font-weight: 650;
}
.metric strong.status-text {
  font-size: 22px;
  padding-top: 6px;
}
.metric p {
  margin: 0;
  color: var(--muted);
  font-size: 14px;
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
  font-size: 15px;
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
  font-size: 14px;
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
  font-size: 13px;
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
  background: #e5ebf5;
}
.exp-top {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  align-items: center;
}
.exp-id {
  font-size: 14px;
  color: #123e8f;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.exp-meta {
  display: flex;
  gap: 12px;
  margin-top: 7px;
  color: var(--text-secondary);
  font-size: 14px;
  flex-wrap: wrap;
}
.exp-time {
  margin-top: 5px;
  color: var(--muted);
  font-size: 14px;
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
  font-size: 14px;
}
.detail-rid {
  margin-top: 4px;
  font-size: 15px;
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
  font-size: 15px;
}
.dialog-note {
  margin: 10px 0 0;
  color: var(--muted);
  font-size: 14px;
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
  .flow-track {
    flex-wrap: wrap;
  }
  .flow-arrow {
    display: none;
  }
  .flow-node {
    flex: 1 1 44%;
  }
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

@media print {
  .experiment-list {
    gap: 5px !important;
  }
  .experiment-list li {
    padding: 6px 9px !important;
  }
  .exp-id {
    font-size: 10pt !important;
  }
  .exp-meta,
  .exp-time {
    font-size: 9pt !important;
    line-height: 1.2 !important;
  }
}
</style>
