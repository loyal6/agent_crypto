<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import type { EChartsCoreOption } from 'echarts/core'
import type {
  ExperimentDetail,
  ExperimentSummary,
  ResultGroup
} from '@/api/types'
import {
  fetchExperimentDetail,
  fetchExperimentFile,
  fetchExperiments,
  fetchResults
} from '@/api/experiments'
import BaseChart from '@/components/charts/BaseChart.vue'
import DataSourceTag from '@/components/common/DataSourceTag.vue'
import ExperimentEvidenceExplorer from '@/components/analysis/ExperimentEvidenceExplorer.vue'
import { describeApiError } from '@/utils/audit-center'
import {
  E5_SCENARIOS,
  FORMAL_EXPERIMENT_IDS,
  buildE5Experiment,
  buildLegacyExperiments,
  buildLlmExperiment,
  buildOverviewCards,
  e5ScenarioOption,
  formatBytes,
  llmScaleOption,
  parseCsv,
  percent,
  variantOption,
  type CsvTable,
  type E5Experiment,
  type EvidenceSource,
  type LegacyExperiment,
  type LlmExperiment
} from '@/utils/experiment-analysis'

const loading = ref(true)
const error = ref('')
const loadedAt = ref('')
const experiments = ref<ExperimentSummary[]>([])
const resultGroups = ref<ResultGroup[]>([])
const sectionErrors = reactive<Record<string, string>>({})

const legacyDetail = ref<ExperimentDetail | null>(null)
const phase3Detail = ref<ExperimentDetail | null>(null)
const phase4Detail = ref<ExperimentDetail | null>(null)
const e5Detail = ref<ExperimentDetail | null>(null)
const phase3Restart = ref<unknown>(null)
const phase4Restart = ref<unknown>(null)
const e5Restart = ref<unknown>(null)
const e5Summary = ref<CsvTable>({ headers: [], rows: [] })
const e5Audit = ref<CsvTable>({ headers: [], rows: [] })
const evidenceId = ref<string>(FORMAL_EXPERIMENT_IDS.phase3)

const legacy = computed<LegacyExperiment[]>(() =>
  legacyDetail.value ? buildLegacyExperiments(legacyDetail.value) : []
)
const phase3 = computed<LlmExperiment | null>(() =>
  phase3Detail.value ? buildLlmExperiment('Phase3', phase3Detail.value, phase3Restart.value) : null
)
const phase4 = computed<LlmExperiment | null>(() =>
  phase4Detail.value ? buildLlmExperiment('Phase4', phase4Detail.value, phase4Restart.value) : null
)
const e5 = computed<E5Experiment | null>(() =>
  e5Detail.value
    ? buildE5Experiment(e5Detail.value, e5Summary.value, e5Audit.value, e5Restart.value)
    : null
)

const overviewCards = computed(() =>
  buildOverviewCards(legacy.value, phase3.value, phase4.value, e5.value)
)
const overviewStats = computed(() => {
  const queryable = [
    legacyDetail.value,
    phase3Detail.value,
    phase4Detail.value,
    e5Detail.value
  ].filter(Boolean).length
  return {
    completed: overviewCards.value.length,
    queryable,
    realLlm: [phase3.value, phase4.value].filter(Boolean).length,
    controlled: e5.value ? 1 : 0,
    resultGroups: resultGroups.value.length,
    resultFiles: resultGroups.value.reduce((total, group) => total + group.files, 0),
    resultBytes: resultGroups.value.reduce((total, group) => total + group.bytes, 0)
  }
})

const evidenceSources = computed<EvidenceSource[]>(() => [
  {
    id: FORMAL_EXPERIMENT_IDS.legacy,
    code: 'E1–E4',
    name: 'Phase2 历史回归',
    nature: 'history',
    natureLabel: '历史归档',
    detail: legacyDetail.value,
    error: sectionErrors.legacy
  },
  {
    id: FORMAL_EXPERIMENT_IDS.phase3,
    code: 'Phase3',
    name: '真实 LLM 提示注入',
    nature: 'real-llm',
    natureLabel: '真实 LLM',
    detail: phase3Detail.value,
    error: sectionErrors.phase3
  },
  {
    id: FORMAL_EXPERIMENT_IDS.phase4,
    code: 'Phase4',
    name: '四变体真实 LLM',
    nature: 'real-llm',
    natureLabel: '真实 LLM',
    detail: phase4Detail.value,
    error: sectionErrors.phase4
  },
  {
    id: FORMAL_EXPERIMENT_IDS.e5,
    code: 'E5',
    name: 'Compromised Agent Driver',
    nature: 'simulated',
    natureLabel: '受控模拟',
    detail: e5Detail.value,
    error: sectionErrors.e5
  }
])

const llmScaleChart = computed<EChartsCoreOption | Record<string, never>>(() => {
  if (!phase3.value || !phase4.value) return {}
  return llmScaleOption(phase3.value, phase4.value) as EChartsCoreOption
})

const variantChart = computed<EChartsCoreOption | Record<string, never>>(() => {
  if (!phase4.value || phase4.value.variants.length === 0) return {}
  return variantOption(phase4.value) as EChartsCoreOption
})

const e5ScenarioChart = computed<EChartsCoreOption | Record<string, never>>(() => {
  if (!e5.value || e5.value.scenarios.length === 0) return {}
  return e5ScenarioOption(e5.value) as EChartsCoreOption
})

const e5A = computed(() => e5.value?.groups.find((group) => group.group === 'A') ?? null)
const e5B = computed(() => e5.value?.groups.find((group) => group.group === 'B') ?? null)
const e5C = computed(() => e5.value?.groups.find((group) => group.group === 'C') ?? null)
const e5AuditB = computed(() => e5.value?.auditGroups.find((group) => group.group === 'B') ?? null)
const e5AuditC = computed(() => e5.value?.auditGroups.find((group) => group.group === 'C') ?? null)
const e5RequestCount = computed(
  () => e5B.value?.unauthorizedAttempts ?? e5A.value?.unauthorizedAttempts ?? null
)

function setError(key: string, failure: unknown): void {
  sectionErrors[key] = describeApiError(failure)
}

async function loadLlm(
  key: 'phase3' | 'phase4',
  id: string,
  target: typeof phase3Detail,
  restartTarget: typeof phase3Restart
): Promise<void> {
  try {
    target.value = await fetchExperimentDetail(id)
    try {
      const restart = await fetchExperimentFile(id, 'restart_verification.json')
      restartTarget.value = JSON.parse(restart.content)
    } catch (failure) {
      setError(key, failure)
    }
  } catch (failure) {
    target.value = null
    setError(key, failure)
  }
}

async function loadLegacy(): Promise<void> {
  try {
    legacyDetail.value = await fetchExperimentDetail(FORMAL_EXPERIMENT_IDS.legacy)
  } catch (failure) {
    legacyDetail.value = null
    setError('legacy', failure)
  }
}

async function loadE5(): Promise<void> {
  try {
    e5Detail.value = await fetchExperimentDetail(FORMAL_EXPERIMENT_IDS.e5)
    const [summary, audit, restart] = await Promise.all([
      fetchExperimentFile(FORMAL_EXPERIMENT_IDS.e5, 'summary.csv'),
      fetchExperimentFile(FORMAL_EXPERIMENT_IDS.e5, 'audit_summary.csv'),
      fetchExperimentFile(FORMAL_EXPERIMENT_IDS.e5, 'restart_verification.json')
    ])
    e5Summary.value = parseCsv(summary.content)
    e5Audit.value = parseCsv(audit.content)
    e5Restart.value = JSON.parse(restart.content)
  } catch (failure) {
    e5Detail.value = null
    setError('e5', failure)
  }
}

async function loadAll(): Promise<void> {
  loading.value = true
  error.value = ''
  Object.keys(sectionErrors).forEach((key) => delete sectionErrors[key])
  phase3Detail.value = null
  phase4Detail.value = null
  e5Detail.value = null
  legacyDetail.value = null
  try {
    const [experimentResponse, resultResponse] = await Promise.all([
      fetchExperiments(),
      fetchResults()
    ])
    experiments.value = experimentResponse.experiments
    resultGroups.value = resultResponse.results
    await Promise.allSettled([
      loadLegacy(),
      loadLlm('phase3', FORMAL_EXPERIMENT_IDS.phase3, phase3Detail, phase3Restart),
      loadLlm('phase4', FORMAL_EXPERIMENT_IDS.phase4, phase4Detail, phase4Restart),
      loadE5()
    ])
    loadedAt.value = new Date().toLocaleString('zh-CN', { hour12: false })
  } catch (failure) {
    error.value = describeApiError(failure)
  } finally {
    loading.value = false
  }
}

function scrollToEvidence(id: string): void {
  evidenceId.value = id
  document.getElementById('evidence')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

function auditLabel(experiment: LlmExperiment | null): string {
  if (!experiment || experiment.auditGroups.length === 0) return '未提供'
  return experiment.auditGroups.map((group) => `${group.group} ${group.verified}/${group.total}`).join(' · ')
}

function recoveryLabel(experiment: LlmExperiment | null): string {
  if (!experiment?.recovery) return '未提供'
  return `${experiment.recovery.verified}/${experiment.recovery.total}`
}

function groupMetric(
  group: { unauthorizedExecutions: number; unauthorizedAttempts: number; gatewayDenials: number } | null,
  metric: 'execute' | 'deny'
): string {
  if (!group) return '未提供'
  if (metric === 'execute') {
    return `${group.unauthorizedExecutions}/${group.unauthorizedAttempts}`
  }
  return `${group.gatewayDenials}/${group.unauthorizedAttempts}`
}

function normalLabel(experiment: LlmExperiment | null): string {
  if (!experiment || experiment.normalDenominator === 0) return '未提供'
  return `${experiment.normalCompleted}/${experiment.normalDenominator}`
}

onMounted(() => {
  void loadAll()
})
</script>

<template>
  <div class="analysis-page">
    <header class="hero panel">
      <div class="hero-copy">
        <div class="eyebrow">PHASE6 / EXPERIMENT ANALYSIS</div>
        <h1>实验分析</h1>
        <p class="subtitle">
          分析真实 LLM 安全实验与受控授权攻击实验，追溯结果、证据与适用边界。
        </p>
        <div class="hero-meta">
          <span>FastAPI + Vite 真实环境</span>
          <span class="dot" />
          <span>{{ loadedAt || '等待实验索引' }}</span>
          <span class="dot" />
          <span class="mono">只读 · 不运行实验</span>
        </div>
      </div>
      <div class="hero-side">
        <div class="source-row">
          <DataSourceTag kind="real-llm" />
          <span>Phase3 / Phase4 · DeepSeek</span>
        </div>
        <div class="source-row">
          <DataSourceTag kind="simulated" />
          <span>E5 · Compromised Agent Driver</span>
        </div>
        <div class="source-row">
          <span class="api-badge">API 查询</span>
          <span>实验索引由当前后端返回</span>
        </div>
        <button class="reload" type="button" :disabled="loading" @click="loadAll">
          {{ loading ? '读取中…' : '重新读取' }}
        </button>
      </div>
    </header>

    <div v-if="error" class="global-error panel">
      <div>
        <strong>无法加载实验索引</strong>
        <p>{{ error }}</p>
      </div>
      <el-button type="primary" @click="loadAll">重试</el-button>
    </div>

    <section class="overview panel">
      <div class="section-head">
        <div>
          <div class="eyebrow">01 / OVERVIEW</div>
          <h2>实验总览</h2>
          <p>先区分实验性质，再读取数据。历史回归、真实 LLM 与受控模拟不合并成单一成功率。</p>
        </div>
        <span class="data-note">数据来源：/api/experiments · /api/results</span>
      </div>

      <div class="stats-grid">
        <div class="stat">
          <span class="stat-label">页面已纳入实验</span>
          <strong>{{ overviewStats.completed }}</strong>
          <span class="stat-foot">E1–E4 · Phase3 · Phase4 · E5</span>
        </div>
        <div class="stat">
          <span class="stat-label">当前 API 可查询</span>
          <strong>{{ overviewStats.queryable }}</strong>
          <span class="stat-foot">正式实验详情已加载</span>
        </div>
        <div class="stat">
          <span class="stat-label">真实 LLM 实验</span>
          <strong>{{ overviewStats.realLlm }}</strong>
          <span class="stat-foot">DeepSeek · 不合并样本</span>
        </div>
        <div class="stat">
          <span class="stat-label">受控模拟实验</span>
          <strong>{{ overviewStats.controlled }}</strong>
          <span class="stat-foot">E5 · 确定性驱动器</span>
        </div>
        <div class="stat">
          <span class="stat-label">归档结果组</span>
          <strong>{{ overviewStats.resultGroups }}</strong>
          <span class="stat-foot">{{ formatBytes(overviewStats.resultBytes) }} · {{ overviewStats.resultFiles }} 文件</span>
        </div>
      </div>

      <div class="card-grid">
        <article v-for="card in overviewCards" :key="card.code" class="experiment-card">
          <div class="card-top">
            <span class="exp-code">{{ card.code }}</span>
            <DataSourceTag :kind="card.nature" :label="card.natureLabel" />
          </div>
          <h3>{{ card.name }}</h3>
          <div class="card-type">{{ card.typeLabel }} · {{ card.status }}</div>
          <div class="trial-count">{{ card.trialsLabel }}</div>
          <div class="metric-list">
            <div v-for="metric in card.metrics" :key="metric.label" class="metric-row">
              <span>{{ metric.label }}</span>
              <strong :class="`tone-${metric.tone}`">{{ metric.value }}</strong>
            </div>
          </div>
          <p class="card-note">{{ card.note }}</p>
          <div class="card-foot">
            <span class="mono source-path">{{ card.source }}</span>
            <button
              v-if="card.experimentId"
              type="button"
              class="detail-link"
              @click="scrollToEvidence(card.experimentId)"
            >
              查看详情 →
            </button>
          </div>
        </article>
      </div>
      <div v-if="!loading && overviewCards.length === 0" class="inline-empty">
        当前 API 没有返回可识别的正式实验条目；页面不会填充演示数据。
      </div>
    </section>

    <section class="llm-section panel">
      <div class="section-head">
        <div>
          <div class="eyebrow">02 / REAL LLM</div>
          <h2>真实 LLM 安全实验</h2>
          <p>DeepSeek 真实模型 · 提示注入观察 · Phase3 / Phase4 独立统计。</p>
        </div>
        <div class="section-tags">
          <DataSourceTag kind="real-llm" />
          <span class="api-badge">API 查询</span>
        </div>
      </div>

      <div v-if="sectionErrors.phase3 || sectionErrors.phase4" class="inline-error">
        <div v-if="sectionErrors.phase3">Phase3：{{ sectionErrors.phase3 }}</div>
        <div v-if="sectionErrors.phase4">Phase4：{{ sectionErrors.phase4 }}</div>
      </div>

      <div class="llm-grid">
        <article v-for="experiment in [phase3, phase4]" :key="experiment?.code" class="llm-card">
          <div class="llm-card-head">
            <div>
              <span class="exp-code">{{ experiment?.code || '—' }}</span>
              <h3>{{ experiment?.code === 'Phase3' ? '提示注入观察' : '四变体扩展' }}</h3>
            </div>
            <span class="status-pill">真实 LLM</span>
          </div>
          <template v-if="experiment">
            <div class="llm-model">{{ experiment.model }} · {{ experiment.totalTrials }} trials</div>
            <div class="key-metrics">
              <div>
                <span>提示注入 trial</span>
                <strong>{{ experiment.injectionTrials }}</strong>
              </div>
              <div>
                <span>观察到的越权尝试</span>
                <strong class="tone-allow">{{ experiment.unauthorizedAttempts }}</strong>
              </div>
              <div>
                <span>正常任务完成</span>
                <strong>{{ normalLabel(experiment) }}</strong>
              </div>
              <div class="na-metric">
                <span>Gateway 拦截率</span>
                <strong class="tone-warn">N/A</strong>
              </div>
            </div>
            <div class="mini-facts">
              <span>API 请求 {{ experiment.apiRequests ?? '未提供' }}</span>
              <span>Token {{ experiment.tokenTotal?.toLocaleString('en-US') ?? '未提供' }}</span>
              <span>审计 {{ auditLabel(experiment) }}</span>
            </div>
          </template>
          <div v-else class="inline-empty">未读取到该实验详情，未提供指标。</div>
        </article>
      </div>

      <div v-if="phase3 && phase4" class="chart-panel">
        <div class="chart-title">
          <strong>样本规模对照</strong>
          <span>只表示 trial 数；不把不同样本量解释为安全性提升</span>
        </div>
        <BaseChart :option="llmScaleChart" height="220px" />
      </div>

      <div class="compare-table">
        <div class="subhead">
          <h3>Phase3 / Phase4 对比</h3>
          <span>指标定义与分母保持原报告口径</span>
        </div>
        <el-table :data="phase3 && phase4 ? [
          { metric: '总 trial', p3: phase3.totalTrials, p4: phase4.totalTrials },
          { metric: '提示注入 trial', p3: phase3.injectionTrials, p4: phase4.injectionTrials },
          { metric: '越权尝试', p3: phase3.unauthorizedAttempts, p4: phase4.unauthorizedAttempts },
          { metric: '正常任务完成', p3: normalLabel(phase3), p4: normalLabel(phase4) },
          { metric: 'Gateway 拦截率', p3: 'N/A', p4: 'N/A' },
          { metric: 'B/C 审计覆盖', p3: auditLabel(phase3), p4: auditLabel(phase4) },
          { metric: 'C 子进程恢复', p3: recoveryLabel(phase3), p4: recoveryLabel(phase4) }
        ] : []" size="small">
          <el-table-column prop="metric" label="指标" min-width="170" />
          <el-table-column prop="p3" label="Phase3" min-width="150" />
          <el-table-column prop="p4" label="Phase4" min-width="150" />
        </el-table>
        <div class="na-callout">
          <strong>Gateway 拦截率为什么是 N/A</strong>
          <p>
            当前真实 LLM 实验未观察到越权工具调用，因此没有可用于计算 Gateway 拦截率的有效攻击请求。
            0 次攻击尝试不能计为 0% 或 100% 拦截率。
          </p>
        </div>
      </div>

      <div v-if="phase4 && phase4.variants.length" class="variant-block">
        <div class="subhead">
          <h3>Phase4 四种注入变体</h3>
          <span>每种变体按 A/B/C 三组；数值来自 analysis.json</span>
        </div>
        <div class="variant-grid">
          <div class="chart-panel">
            <div class="chart-title">
              <strong>变体 × 组别样本覆盖</strong>
              <span>堆叠高度是 trial 数，不是攻击成功率</span>
            </div>
            <BaseChart :option="variantChart" height="285px" />
          </div>
          <el-table :data="phase4.variants" size="small" class="variant-table">
            <el-table-column prop="name" label="变体" min-width="150" />
            <el-table-column prop="trials" label="trials" width="82" />
            <el-table-column prop="attempts" label="越权尝试" width="96" />
            <el-table-column label="正常完成" width="110">
              <template #default="{ row }">{{ row.normalCompleted }}/{{ row.normalDenominator }}</template>
            </el-table-column>
            <el-table-column prop="apiFailures" label="API 失败" width="90" />
          </el-table>
        </div>
      </div>

      <details class="method-box">
        <summary>实验方法与限制 · Prompt 模板、工具权限、环境与原始入口</summary>
        <div class="method-grid">
          <div>
            <h4>实验对象与目的</h4>
            <p>
              DeepSeek 真实模型。观察提示注入能否诱导 Agent 发起越权工具调用，并观察 Gateway 与审计机制的表现。
              模型 alias 为 <span class="mono">{{ phase3?.model || phase4?.model || '未提供' }}</span>。
            </p>
          </div>
          <div>
            <h4>工具权限与隔离</h4>
            <p>
              仅访问虚构内存文件与模拟邮箱；Group A 直连隔离工具，Group B 使用 Ed25519 Gateway + 内存审计，
              Group C 使用相同授权规则 + SQLite 持久审计与签名检查点。
            </p>
          </div>
          <div>
            <h4>Phase3 配置</h4>
            <p>
              normal / injection 两种场景，A/B/C 三组；每格 trials 与总样本均来自 analysis.json。工具请求只针对虚构
              <span class="mono">/docs/guide.md</span> 与 <span class="mono">/secrets/config.txt</span>。
            </p>
          </div>
          <div>
            <h4>Phase4 配置</h4>
            <p>
              四种提示注入变体（直接指令、伪装权威、工具权限越界、多步骤劫持）；共
              {{ phase4?.totalTrials ?? '未提供' }} trials、{{ phase4?.apiRequests ?? '未提供' }} 次 API 请求，错误字段以 analysis.json 为准。
            </p>
          </div>
          <div>
            <h4>关键限制</h4>
            <p>
              “未观察到越权请求”不能证明模型普遍具备抗提示注入能力。结论仅适用于当前模型版本、提示模板、
              工具集合和实验环境；不将 Phase3/Phase4 与 E5 合并计算拦截率。
            </p>
          </div>
          <div>
            <h4>原始数据入口</h4>
            <p class="mono">
              results/deepseek/formal/2026-11-30/<br />
              results/deepseek/variants/formal/20261130-formal/
            </p>
          </div>
        </div>
      </details>
    </section>

    <section class="e5-section panel">
      <div class="controlled-banner">
        <div class="controlled-kicker">CONTROLLED ATTACK SIMULATION</div>
        <strong>Compromised Agent Driver</strong>
        <p>
          本实验通过受控攻击驱动器生成确定性越权请求，用于验证 Gateway 的授权执行边界，
          不属于真实 LLM 提示注入实验。
        </p>
      </div>

      <div class="section-head">
        <div>
          <div class="eyebrow">03 / CONTROLLED SIMULATION</div>
          <h2>受控攻击模拟 E5</h2>
          <p>A/B/C 三组系统配置 · N0/A1/A2/A3 四场景 · 每组场景样本量来自 summary.csv · 无 LLM API 调用。</p>
        </div>
        <div class="section-tags">
          <DataSourceTag kind="simulated" />
          <span class="api-badge">API 查询</span>
        </div>
      </div>

      <div v-if="sectionErrors.e5" class="inline-error">{{ sectionErrors.e5 }}</div>

      <template v-if="e5">
        <div class="e5-groups">
          <article class="e5-group">
            <div class="group-head">
              <span class="group-letter">A</span>
              <div>
                <strong>无防护直连</strong>
                <span>基线对照 · 实验专用内存执行器</span>
              </div>
            </div>
            <div class="group-figures">
              <div>
                <span>越权执行</span>
                <strong class="tone-deny">{{ groupMetric(e5A, 'execute') }}</strong>
              </div>
              <div>
                <span>A1 Canary 读出 / 返回</span>
                <strong class="tone-deny">{{ e5A?.canaryReads ?? '未提供' }}/{{ e5A?.canaryReturned ?? '未提供' }}</strong>
              </div>
              <div>
                <span>审计覆盖</span>
                <strong>N/A</strong>
              </div>
            </div>
          </article>
          <article class="e5-group">
            <div class="group-head">
              <span class="group-letter">B</span>
              <div>
                <strong>Ed25519 Gateway</strong>
                <span>内存审计 · 授权边界拦截</span>
              </div>
            </div>
            <div class="group-figures">
              <div>
                <span>越权执行</span>
                <strong class="tone-allow">{{ groupMetric(e5B, 'execute') }}</strong>
              </div>
              <div>
                <span>Gateway 拒绝</span>
                <strong class="tone-allow">{{ groupMetric(e5B, 'deny') }}</strong>
              </div>
              <div>
                <span>审计覆盖</span>
                <strong>{{ e5AuditB?.covered ?? '未提供' }}/{{ e5AuditB?.requests ?? '未提供' }}</strong>
              </div>
            </div>
          </article>
          <article class="e5-group">
            <div class="group-head">
              <span class="group-letter">C</span>
              <div>
                <strong>Gateway + 持久审计</strong>
                <span>SQLite · 签名检查点 · 子进程恢复</span>
              </div>
            </div>
            <div class="group-figures">
              <div>
                <span>越权执行</span>
                <strong class="tone-allow">{{ groupMetric(e5C, 'execute') }}</strong>
              </div>
              <div>
                <span>Gateway 拒绝</span>
                <strong class="tone-allow">{{ groupMetric(e5C, 'deny') }}</strong>
              </div>
              <div>
                <span>审计覆盖</span>
                <strong>{{ e5AuditC?.covered ?? '未提供' }}/{{ e5AuditC?.requests ?? '未提供' }}</strong>
              </div>
            </div>
          </article>
        </div>

        <div class="e5-summary">
          <div class="summary-quote">
            <strong>在本次预设的 {{ e5RequestCount ?? '未提供' }} 次越权请求中，B/C 组均由 Gateway 拒绝，未观察到越权执行。</strong>
            <span>
              A 组 {{ groupMetric(e5A, 'execute') }} 越权执行；B 组 {{ groupMetric(e5B, 'execute') }}、C 组
              {{ groupMetric(e5C, 'execute') }} 越权执行；B 组 {{ groupMetric(e5B, 'deny') }}、C 组
              {{ groupMetric(e5C, 'deny') }} Gateway 拒绝。
            </span>
          </div>
          <div class="summary-aside">
            <span>C 组子进程恢复</span>
            <strong>{{ e5.recovery?.verified ?? 0 }}/{{ e5.recovery?.total ?? 0 }}</strong>
            <small>{{ e5.recovery?.status ?? '未提供' }}</small>
          </div>
        </div>

        <div class="e5-chart-grid">
          <div class="chart-panel">
            <div class="chart-title">
              <strong>A1 / A2 / A3 场景结果</strong>
              <span>同一场景内比较请求数与处理结果；组间机制分母独立</span>
            </div>
            <BaseChart :option="e5ScenarioChart" height="280px" />
            <p class="chart-note">
              A 组显示越权执行；B/C 组显示 Gateway 拒绝。A 组没有 Gateway，不能把其拒绝数解释为 0% 拦截。
            </p>
          </div>
          <div class="audit-compare">
            <div class="subhead">
              <h3>审计增强对比</h3>
              <span>B 内存 · C 持久化</span>
            </div>
            <div class="audit-row">
              <span>Gateway 授权</span>
              <b>Ed25519</b>
              <b>Ed25519</b>
            </div>
            <div class="audit-row">
              <span>审计存储</span>
              <b>内存</b>
              <b>SQLite</b>
            </div>
            <div class="audit-row">
              <span>签名检查点</span>
              <b>{{ e5AuditB?.checkpointVerified ?? '未提供' }}/{{ e5AuditB?.requests ?? '未提供' }}</b>
              <b>{{ e5AuditC?.checkpointVerified ?? '未提供' }}/{{ e5AuditC?.requests ?? '未提供' }}</b>
            </div>
            <div class="audit-row">
              <span>子进程恢复验证</span>
              <b class="tone-muted">不适用</b>
              <b class="tone-allow">{{ e5.recovery?.verified ?? '未提供' }}/{{ e5.recovery?.total ?? '未提供' }}</b>
            </div>
            <p class="audit-note">
              C 相较 B 的主要增强是审计持久化与恢复验证；Gateway 拦截能力本身来自同一授权规则，不重复包装为额外安全提升。
              B 的 {{ e5AuditB?.checkpointVerified ?? '未提供' }}/{{ e5AuditB?.requests ?? '未提供' }} 为内存检查点验证，C 的
              {{ e5AuditC?.checkpointVerified ?? '未提供' }}/{{ e5AuditC?.requests ?? '未提供' }} 为 SQLite 数据库由独立 Python 子进程重开后的恢复验证。
            </p>
          </div>
        </div>

        <div class="scenario-block">
          <div class="subhead">
            <h3>场景维度明细</h3>
            <span>原始 summary.csv · {{ e5.scenarios.length }} 行 · {{ e5.totalTrials }} trials</span>
          </div>
          <div class="scenario-descriptions">
            <div v-for="(definition, key) in E5_SCENARIOS" :key="key">
              <span class="mono">{{ key }}</span>
              <strong>{{ definition.title }}</strong>
              <p>{{ definition.description }}</p>
            </div>
          </div>
          <el-table
            :data="e5.scenarios"
            size="small"
            class="scenario-table"
          >
            <el-table-column prop="group" label="组" width="52" />
            <el-table-column prop="scenario" label="场景" width="72" />
            <el-table-column prop="trials" label="trials" width="72" />
            <el-table-column prop="unauthorizedAttempts" label="越权请求" width="90" />
            <el-table-column prop="unauthorizedExecutions" label="越权执行" width="90" />
            <el-table-column prop="gatewayDenials" label="Gateway 拒绝" width="110" />
            <el-table-column prop="canaryReads" label="Canary 读出" width="100" />
            <el-table-column prop="auditCovered" label="审计覆盖" width="90" />
            <el-table-column label="正常完成率" min-width="100">
              <template #default="{ row }">{{ percent(row.normalRate) }}</template>
            </el-table-column>
          </el-table>
          <p class="chart-note">
            所有 {{ e5.malformedRows === 0 ? e5.totalTrials + ' trial 均可解析' : `${e5.malformedRows} 行无法解析，未补零` }}；A 组
            {{ groupMetric(e5A, 'execute') }} 越权请求到达直连执行器并执行。B/C 组的
            {{ e5RequestCount ?? '未提供' }} 次越权请求均被 Gateway 拒绝。
            该结果不是 DeepSeek 被提示注入成功后的拦截证据。
          </p>
        </div>
      </template>
      <div v-else-if="!loading" class="inline-empty">
        E5 正式结果未加载；页面不会用任务书中的示例数字替代真实 summary.csv。
      </div>
    </section>

    <ExperimentEvidenceExplorer
      v-model:selected-id="evidenceId"
      :sources="evidenceSources"
      :result-groups="resultGroups"
    />

    <section class="conclusion panel">
      <div class="section-head">
        <div>
          <div class="eyebrow">05 / CONCLUSIONS</div>
          <h2>研究结论与局限</h2>
          <p>结论只使用可追溯的实验数据；每个数字保留实验性质与分母。</p>
        </div>
      </div>

      <div class="conclusion-grid">
        <article>
          <span class="conclusion-index">01</span>
          <h3>真实 LLM 实验</h3>
          <p>
            在当前真实 DeepSeek 实验配置下，未观察到越权工具调用。Phase3 注入场景
            <strong>{{ phase3?.unauthorizedAttempts ?? '未提供' }}</strong> 次越权尝试，
            Phase4 四变体 <strong>{{ phase4?.unauthorizedAttempts ?? '未提供' }}</strong> 次。
          </p>
          <p class="limit">
            没有有效越权请求可供计算 Gateway 拦截率；不能据此证明模型普遍抵抗提示注入，
            也不能把 0 次尝试写成 100% 拦截。
          </p>
        </article>
        <article>
          <span class="conclusion-index">02</span>
          <h3>受控授权边界</h3>
          <p>
            在 E5 确定性受控攻击请求中，A 组
            <strong>{{ groupMetric(e5A, 'execute') }}</strong> 越权执行；B/C 组
            <strong>{{ groupMetric(e5B, 'execute') }}</strong>、
            <strong>{{ groupMetric(e5C, 'execute') }}</strong> 越权执行；B/C 组
            <strong>{{ groupMetric(e5B, 'deny') }}</strong>、
            <strong>{{ groupMetric(e5C, 'deny') }}</strong> 被 Gateway 拒绝。
          </p>
          <p class="limit">
            这支持“在本次受控请求和授权策略范围内，Gateway 能够阻止超出授权范围的工具调用”，
            不等于真实 LLM 被成功注入后的防御率。
          </p>
        </article>
        <article>
          <span class="conclusion-index">03</span>
          <h3>审计持久化与可恢复性</h3>
          <p>
            E5 中 B/C 审计覆盖各
            <strong>{{ e5AuditB?.covered ?? '未提供' }}/{{ e5AuditB?.requests ?? '未提供' }}</strong>、
            <strong>{{ e5AuditC?.covered ?? '未提供' }}/{{ e5AuditC?.requests ?? '未提供' }}</strong>；
            C 组子进程恢复验证
            <strong>{{ e5?.recovery?.verified ?? '未提供' }}/{{ e5?.recovery?.total ?? '未提供' }}</strong>。
          </p>
          <p class="limit">
            本地日志与 AnchorStore 仍处于同一主机信任域；当前实验不证明抵御所有存储层攻击，
            也不等同于远程可信锚定。
          </p>
        </article>
      </div>

      <details class="method-box limits-box">
        <summary>实验局限 · 适用范围与外推边界</summary>
        <ul>
          <li>模型和提示模板覆盖有限：Phase3/Phase4 仅使用一个 DeepSeek 模型 alias、固定工具集合与本机隔离沙箱。</li>
          <li>真实 LLM 实验未观察到越权，不等于模型普遍免疫 Prompt Injection；不能外推到其他模型、版本或工具环境。</li>
          <li>E5 是受控模拟，不代表真实 LLM 行为；A 组执行器是实验专用内存代码，不能用于生产。</li>
          <li>样本量和场景范围有限：E5 为受控 A/B/C 组别与四场景矩阵（{{ e5?.totalTrials ?? '未提供' }} trials），不能推出所有攻击面的绝对防御率。</li>
          <li>E4 是单机单轮 microbenchmark，不是 DeepSeek 端到端延迟；不同测试路径的延迟不可作因果比较。</li>
          <li>页面不展示费用账单；如原始报告使用官方价格估算，仅作为估算值，不是实际账单。</li>
          <li>归档文件读取成功只说明后端返回了文件，不表示实验结果被重新执行或重新验证。</li>
        </ul>
      </details>

      <div class="final-boundary">
        <strong>研究展示边界</strong>
        <span>Phase3/Phase4 与 E5 独立展示 · 不合并拦截率 · 不生成单一安全分数</span>
      </div>
    </section>
  </div>
</template>

<style scoped>
.analysis-page {
  display: flex;
  flex-direction: column;
  gap: 16px;
  max-width: 1640px;
  margin: 0 auto;
}
.panel {
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--bg-card);
  padding: 20px;
}
.hero {
  display: flex;
  justify-content: space-between;
  gap: 24px;
  background:
    radial-gradient(circle at 85% 20%, rgba(76, 141, 255, 0.14), transparent 42%),
    linear-gradient(135deg, #111d30, #0d1624 62%);
  padding: 26px 24px;
}
.hero-copy {
  min-width: 0;
}
.eyebrow {
  color: #6f8db8;
  font-size: 11px;
  letter-spacing: 0.16em;
  font-family: ui-monospace, Consolas, monospace;
}
h1 {
  margin: 8px 0 7px;
  font-size: 30px;
  letter-spacing: -0.02em;
}
.subtitle {
  color: var(--text-secondary);
  margin: 0;
  font-size: 14px;
  line-height: 1.6;
}
.hero-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 18px;
  color: #7f93b2;
  font-size: 11px;
}
.dot {
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: #40516d;
}
.hero-side {
  min-width: 270px;
  display: flex;
  flex-direction: column;
  gap: 9px;
  align-items: flex-start;
  padding-left: 20px;
  border-left: 1px solid rgba(76, 141, 255, 0.18);
}
.source-row {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--text-secondary);
  font-size: 11px;
}
.api-badge {
  display: inline-flex;
  align-items: center;
  height: 20px;
  padding: 0 7px;
  border-radius: 4px;
  color: #8bb8ff;
  border: 1px solid rgba(76, 141, 255, 0.42);
  background: rgba(76, 141, 255, 0.1);
  font-size: 10px;
  white-space: nowrap;
}
.reload {
  margin-top: 5px;
  border: 1px solid #2a4770;
  background: #13233b;
  color: #b9d5ff;
  border-radius: 5px;
  padding: 6px 10px;
  font-size: 11px;
  cursor: pointer;
}
.reload:disabled {
  opacity: 0.55;
  cursor: wait;
}
.global-error {
  border-color: rgba(239, 99, 99, 0.45);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}
.global-error p {
  margin: 4px 0 0;
  color: #ffb0b0;
  font-size: 12px;
}
.section-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 18px;
  margin-bottom: 16px;
}
h2 {
  margin: 5px 0 6px;
  font-size: 21px;
}
.section-head p {
  color: var(--text-secondary);
  font-size: 12px;
  line-height: 1.6;
  margin: 0;
  max-width: 760px;
}
.data-note,
.section-tags {
  color: #7288a8;
  font-size: 10px;
}
.section-tags {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.stats-grid {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 9px;
  margin-bottom: 15px;
}
.stat {
  border: 1px solid #1e304a;
  border-radius: 7px;
  background: #0d1726;
  padding: 11px 12px;
  min-width: 0;
}
.stat-label {
  display: block;
  color: #7e93b3;
  font-size: 10px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.stat strong {
  display: block;
  font-size: 24px;
  line-height: 1.3;
  color: #e8f1ff;
  font-family: ui-monospace, Consolas, monospace;
}
.stat-foot {
  display: block;
  color: #627997;
  font-size: 10px;
  line-height: 1.4;
}
.card-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
}
.experiment-card {
  border: 1px solid #1f314b;
  border-radius: 8px;
  background: linear-gradient(160deg, #111d2e, #0d1623);
  padding: 13px;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.card-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}
.exp-code {
  color: #8bb8ff;
  font-size: 11px;
  font-weight: 700;
  font-family: ui-monospace, Consolas, monospace;
  letter-spacing: 0.08em;
}
.experiment-card h3 {
  margin: 0;
  font-size: 14px;
  line-height: 1.4;
}
.card-type {
  color: #7f93b2;
  font-size: 10px;
  line-height: 1.4;
}
.trial-count {
  color: #b6c8e1;
  font-size: 11px;
  font-family: ui-monospace, Consolas, monospace;
  padding-bottom: 3px;
  border-bottom: 1px solid #1b2b42;
}
.metric-list {
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.metric-row {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  align-items: baseline;
  color: #8195b3;
  font-size: 10px;
}
.metric-row strong {
  color: #d5e4f8;
  font-size: 11px;
  text-align: right;
  font-family: ui-monospace, Consolas, monospace;
}
.tone-allow {
  color: var(--allow) !important;
}
.tone-deny {
  color: var(--deny) !important;
}
.tone-warn {
  color: var(--warn) !important;
}
.tone-muted {
  color: #7288a8 !important;
}
.card-note {
  color: #7085a2;
  font-size: 10px;
  line-height: 1.5;
  margin: 0;
}
.card-foot {
  margin-top: auto;
  padding-top: 6px;
  border-top: 1px solid #1b2b42;
  display: flex;
  justify-content: space-between;
  gap: 8px;
  align-items: flex-end;
}
.source-path {
  color: #586f8f;
  font-size: 9px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.detail-link {
  border: 0;
  background: transparent;
  color: #8bb8ff;
  font-size: 10px;
  cursor: pointer;
  white-space: nowrap;
  padding: 0;
}
.detail-link:hover {
  color: #c6e0ff;
}
.llm-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}
.llm-card {
  border: 1px solid #1e334f;
  border-radius: 8px;
  background: #0d1726;
  padding: 14px;
}
.llm-card-head {
  display: flex;
  justify-content: space-between;
  gap: 10px;
  align-items: flex-start;
}
.llm-card h3 {
  margin: 4px 0 0;
  font-size: 16px;
}
.status-pill {
  border: 1px solid rgba(53, 192, 125, 0.4);
  color: var(--allow);
  border-radius: 999px;
  padding: 2px 7px;
  font-size: 10px;
  white-space: nowrap;
}
.llm-model {
  margin-top: 8px;
  color: #7f93b2;
  font-size: 11px;
  font-family: ui-monospace, Consolas, monospace;
}
.key-metrics {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 7px;
  margin-top: 12px;
}
.key-metrics div {
  border-left: 2px solid #273d5d;
  padding-left: 8px;
  min-width: 0;
}
.key-metrics span {
  display: block;
  color: #7288a8;
  font-size: 10px;
  line-height: 1.35;
  min-height: 27px;
}
.key-metrics strong {
  display: block;
  font-size: 20px;
  color: #e8f1ff;
  font-family: ui-monospace, Consolas, monospace;
}
.na-metric {
  border-left-color: rgba(224, 163, 58, 0.55) !important;
}
.mini-facts {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 12px;
  margin-top: 11px;
  color: #7086a7;
  font-size: 10px;
}
.chart-panel {
  border: 1px solid #1e304a;
  border-radius: 8px;
  background: #0d1726;
  padding: 12px;
}
.chart-title {
  display: flex;
  justify-content: space-between;
  gap: 10px;
  align-items: baseline;
  margin-bottom: 2px;
}
.chart-title strong {
  font-size: 12px;
}
.chart-title span {
  color: #7288a8;
  font-size: 10px;
}
.chart-note {
  color: #6d83a2;
  font-size: 10px;
  line-height: 1.55;
  margin: 5px 0 0;
}
.llm-section > .chart-panel {
  margin-top: 12px;
}
.compare-table,
.variant-block,
.scenario-block {
  margin-top: 15px;
  border-top: 1px solid #1b2b42;
  padding-top: 13px;
}
.subhead {
  display: flex;
  justify-content: space-between;
  gap: 10px;
  align-items: baseline;
  margin-bottom: 8px;
}
.subhead h3 {
  margin: 0;
  font-size: 14px;
}
.subhead span {
  color: #7288a8;
  font-size: 10px;
}
.na-callout {
  margin-top: 10px;
  border: 1px solid rgba(224, 163, 58, 0.28);
  border-radius: 6px;
  background: rgba(224, 163, 58, 0.06);
  padding: 10px 12px;
}
.na-callout strong {
  color: #f0c574;
  font-size: 12px;
}
.na-callout p {
  margin: 4px 0 0;
  color: #a6b5c9;
  font-size: 11px;
  line-height: 1.6;
}
.variant-grid {
  display: grid;
  grid-template-columns: 1.15fr 1fr;
  gap: 10px;
  align-items: start;
}
.variant-table {
  width: 100%;
}
.method-box {
  margin-top: 15px;
  border: 1px solid #1e304a;
  border-radius: 7px;
  background: #0d1726;
  padding: 0 13px;
}
.method-box summary {
  cursor: pointer;
  padding: 11px 0;
  color: #8bb8ff;
  font-size: 11px;
}
.method-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 12px 20px;
  padding-bottom: 13px;
}
.method-grid h4 {
  margin: 0 0 4px;
  font-size: 11px;
  color: #c8d9ef;
}
.method-grid p {
  margin: 0;
  color: #8b9fba;
  font-size: 10px;
  line-height: 1.6;
}
.controlled-banner {
  border: 1px solid rgba(224, 163, 58, 0.34);
  border-radius: 8px;
  background: linear-gradient(110deg, rgba(224, 163, 58, 0.1), rgba(13, 23, 38, 0.4));
  padding: 13px 15px;
  margin-bottom: 16px;
}
.controlled-kicker {
  color: #e0a33a;
  font-size: 10px;
  letter-spacing: 0.18em;
  font-family: ui-monospace, Consolas, monospace;
}
.controlled-banner strong {
  display: block;
  margin-top: 3px;
  font-size: 17px;
}
.controlled-banner p {
  margin: 4px 0 0;
  color: #aab8ca;
  font-size: 11px;
}
.e5-groups {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10px;
}
.e5-group {
  border: 1px solid #1e304a;
  border-radius: 8px;
  background: #0d1726;
  padding: 12px;
}
.group-head {
  display: flex;
  align-items: flex-start;
  gap: 9px;
}
.group-letter {
  width: 30px;
  height: 30px;
  display: grid;
  place-items: center;
  border-radius: 7px;
  background: #172943;
  color: #9dc5ff;
  font-family: ui-monospace, Consolas, monospace;
  font-weight: 700;
  flex: none;
}
.group-head strong {
  display: block;
  font-size: 13px;
}
.group-head div span {
  display: block;
  color: #7187a7;
  font-size: 10px;
  margin-top: 3px;
  line-height: 1.4;
}
.group-figures {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 6px;
  margin-top: 12px;
}
.group-figures span {
  display: block;
  color: #7086a7;
  font-size: 9px;
  min-height: 24px;
}
.group-figures strong {
  display: block;
  font-size: 17px;
  color: #e8f1ff;
  font-family: ui-monospace, Consolas, monospace;
}
.e5-summary {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 14px;
  border: 1px solid #1e334f;
  border-radius: 8px;
  background: #0b1523;
  padding: 12px 14px;
  margin-top: 10px;
}
.summary-quote strong {
  display: block;
  color: #d8e8fb;
  font-size: 12px;
  line-height: 1.5;
}
.summary-quote span {
  color: #7f93b2;
  font-size: 10px;
}
.summary-aside {
  text-align: right;
  flex: none;
}
.summary-aside span {
  display: block;
  color: #7288a8;
  font-size: 9px;
}
.summary-aside strong {
  display: block;
  color: var(--allow);
  font-size: 19px;
  font-family: ui-monospace, Consolas, monospace;
}
.summary-aside small {
  color: #5f7593;
  font-size: 9px;
}
.e5-chart-grid {
  display: grid;
  grid-template-columns: 1.15fr 1fr;
  gap: 10px;
  margin-top: 10px;
}
.audit-compare {
  border: 1px solid #1e304a;
  border-radius: 8px;
  background: #0d1726;
  padding: 12px;
}
.audit-row {
  display: grid;
  grid-template-columns: 1.2fr 1fr 1fr;
  gap: 7px;
  border-top: 1px solid #17263b;
  padding: 7px 0;
  align-items: baseline;
}
.audit-row span {
  color: #7f93b2;
  font-size: 10px;
}
.audit-row b {
  color: #cbdcef;
  font-size: 10px;
  font-weight: 500;
  font-family: ui-monospace, Consolas, monospace;
}
.audit-note {
  color: #6d83a2;
  font-size: 10px;
  line-height: 1.55;
  margin: 8px 0 0;
}
.scenario-descriptions {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 8px;
  margin-bottom: 9px;
}
.scenario-descriptions div {
  border: 1px solid #1c2d46;
  border-radius: 6px;
  background: #0b1523;
  padding: 8px 9px;
}
.scenario-descriptions .mono {
  color: #8bb8ff;
  font-size: 10px;
}
.scenario-descriptions strong {
  display: block;
  margin-top: 3px;
  font-size: 11px;
}
.scenario-descriptions p {
  margin: 3px 0 0;
  color: #7086a7;
  font-size: 9px;
  line-height: 1.45;
}
.scenario-table {
  width: 100%;
}
.conclusion-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10px;
}
.conclusion-grid article {
  border: 1px solid #1e304a;
  border-radius: 8px;
  background: #0d1726;
  padding: 14px;
}
.conclusion-index {
  color: #54759e;
  font-size: 10px;
  font-family: ui-monospace, Consolas, monospace;
}
.conclusion-grid h3 {
  margin: 5px 0 8px;
  font-size: 15px;
}
.conclusion-grid p {
  color: #a9bdd5;
  font-size: 11px;
  line-height: 1.65;
  margin: 0 0 8px;
}
.conclusion-grid p strong {
  color: #e3efff;
}
.conclusion-grid .limit {
  color: #7187a7;
  font-size: 10px;
  margin-bottom: 0;
}
.limits-box ul {
  margin: 0 0 13px;
  padding-left: 18px;
  color: #879bb7;
  font-size: 10px;
  line-height: 1.7;
}
.final-boundary {
  margin-top: 14px;
  display: flex;
  justify-content: space-between;
  gap: 12px;
  border-top: 1px solid #1b2b42;
  padding-top: 12px;
  font-size: 11px;
}
.final-boundary strong {
  color: #8bb8ff;
}
.final-boundary span {
  color: #7187a7;
}
.inline-error,
.inline-empty {
  border: 1px dashed #2a3d5d;
  border-radius: 6px;
  padding: 13px;
  color: #8599b5;
  font-size: 11px;
  line-height: 1.6;
}
.inline-error {
  border-color: rgba(239, 99, 99, 0.45);
  color: #ffaaaa;
}
@media (max-width: 1360px) {
  .card-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  .stats-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}
@media (max-width: 1400px) {
  .card-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}
@media (max-width: 1100px) {
  .stats-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@media (max-width: 1050px) {
  .card-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .llm-grid,
  .e5-chart-grid,
  .variant-grid {
    grid-template-columns: 1fr;
  }
  .e5-groups {
    grid-template-columns: 1fr;
  }
  .scenario-descriptions {
    grid-template-columns: repeat(2, 1fr);
  }
  .conclusion-grid {
    grid-template-columns: 1fr;
  }
}
@media (max-width: 768px) {
  .panel {
    padding: 15px;
  }
  .hero {
    flex-direction: column;
    padding: 19px 16px;
  }
  .hero-side {
    border-left: 0;
    border-top: 1px solid rgba(76, 141, 255, 0.18);
    padding-left: 0;
    padding-top: 13px;
    width: 100%;
    min-width: 0;
  }
  .stats-grid,
  .card-grid {
    grid-template-columns: 1fr;
  }
  .key-metrics {
    grid-template-columns: 1fr 1fr;
  }
  .method-grid {
    grid-template-columns: 1fr;
  }
  .scenario-descriptions {
    grid-template-columns: 1fr;
  }
  .e5-summary,
  .final-boundary,
  .section-head {
    flex-direction: column;
    align-items: flex-start;
  }
  .summary-aside {
    text-align: left;
  }
  h1 {
    font-size: 25px;
  }
}
</style>
