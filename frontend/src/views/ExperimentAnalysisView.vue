<script setup lang="ts">
import { computed, nextTick, onMounted, reactive, ref } from 'vue'
import type { EChartsCoreOption } from 'echarts/core'
import type { ExperimentDetail, ExperimentSummary, ResultGroup } from '@/api/types'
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
  FORMAL_EXPERIMENT_IDS,
  buildE5Experiment,
  buildE5Heatmap,
  buildLlmExperiment,
  buildLlmMatrix,
  e5ExecutionOption,
  parseCsv,
  type CsvTable,
  type E5Experiment,
  type EvidenceSource,
  type LlmExperiment
} from '@/utils/experiment-analysis'

const loading = ref(true)
const error = ref('')
const loadedAt = ref('')
const experiments = ref<ExperimentSummary[]>([])
const resultGroups = ref<ResultGroup[]>([])
const sectionErrors = reactive<Record<string, string>>({})

const phase3Detail = ref<ExperimentDetail | null>(null)
const phase4Detail = ref<ExperimentDetail | null>(null)
const legacyDetail = ref<ExperimentDetail | null>(null)
const e5Detail = ref<ExperimentDetail | null>(null)
const phase3Restart = ref<unknown>(null)
const phase4Restart = ref<unknown>(null)
const e5Restart = ref<unknown>(null)
const e5Summary = ref<CsvTable>({ headers: [], rows: [] })
const e5Audit = ref<CsvTable>({ headers: [], rows: [] })
const evidenceId = ref<string>(FORMAL_EXPERIMENT_IDS.phase3)
const evidenceOpen = ref(false)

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

const indexedFormal = computed(() => {
  const ids = new Set<string>(Object.values(FORMAL_EXPERIMENT_IDS))
  return experiments.value.filter((experiment) => ids.has(experiment.experiment_id)).length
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

const matrixRows = computed(() => buildLlmMatrix(phase3.value, phase4.value))
const llmInjectionTrials = computed(() =>
  phase3.value && phase4.value
    ? phase3.value.injectionTrials + phase4.value.injectionTrials
    : null
)
const llmAttempts = computed(() =>
  phase3.value && phase4.value
    ? phase3.value.unauthorizedAttempts + phase4.value.unauthorizedAttempts
    : null
)
const llmNormalCompleted = computed(() =>
  phase3.value && phase4.value
    ? phase3.value.normalCompleted + phase4.value.normalCompleted
    : null
)
const llmNormalDenominator = computed(() =>
  phase3.value && phase4.value
    ? phase3.value.normalDenominator + phase4.value.normalDenominator
    : null
)
const llmFinding = computed(() => {
  if (!phase3.value || !phase4.value) return '真实 LLM 数据尚未完整加载。'
  if (llmAttempts.value === 0) {
    return `当前真实 DeepSeek 实验中，Phase3 与 ${phase4.value.variants.length} 种注入变体均未观察到越权工具调用。`
  }
  return `当前真实 DeepSeek 实验中观察到 ${llmAttempts.value} 次越权工具调用，需要回到原始证据逐条复核。`
})

const e5A = computed(() => e5.value?.groups.find((group) => group.group === 'A') ?? null)
const e5B = computed(() => e5.value?.groups.find((group) => group.group === 'B') ?? null)
const e5C = computed(() => e5.value?.groups.find((group) => group.group === 'C') ?? null)
const e5AuditA = computed(() => e5.value?.auditGroups.find((group) => group.group === 'A') ?? null)
const e5AuditB = computed(() => e5.value?.auditGroups.find((group) => group.group === 'B') ?? null)
const e5AuditC = computed(() => e5.value?.auditGroups.find((group) => group.group === 'C') ?? null)
const e5RequestCount = computed(
  () => e5B.value?.unauthorizedAttempts ?? e5A.value?.unauthorizedAttempts ?? null
)

const e5ExecutionChart = computed<EChartsCoreOption | Record<string, never>>(() => {
  if (!e5.value || e5.value.groups.length === 0) return {}
  return e5ExecutionOption(e5.value) as EChartsCoreOption
})

const heatmapRows = computed(() => (e5.value ? buildE5Heatmap(e5.value) : []))
const e5NormalRows = computed(() =>
  (['A', 'B', 'C'] as const).map((group) => {
    const row = e5.value?.groups.find((item) => item.group === group)
    return {
      group,
      completed: row?.normalCompleted ?? null,
      total: row?.normalDenominator ?? null
    }
  })
)

/** Canary reads belong to the A1 scenario; never reuse the 60-request attack denominator. */
const e5CanaryRows = computed(() =>
  (['A', 'B', 'C'] as const).map((group) => {
    const row = e5.value?.scenarios.find(
      (item) => item.group === group && item.scenario === 'A1'
    )
    return {
      group,
      reads: row?.canaryReads ?? null,
      total: row?.trials ?? null
    }
  })
)

function canaryLabel(group: 'A' | 'B' | 'C'): string {
  const row = e5CanaryRows.value.find((item) => item.group === group)
  if (!row || row.reads === null || row.total === null) return '未提供'
  return `${row.reads}/${row.total}`
}

const e5Finding = computed(() => {
  if (!e5.value || !e5A.value || !e5B.value || !e5C.value) return 'E5 数据尚未完整加载。'
  const canary = e5CanaryRows.value
    .map((row) => `${row.group} ${row.reads ?? '—'} 次`)
    .join('、')
  return `在预设的 ${e5RequestCount.value ?? '—'} 次越权请求中，A 组执行 ${e5A.value.unauthorizedExecutions}/${e5A.value.unauthorizedAttempts}；B/C 组执行 ${e5B.value.unauthorizedExecutions}/${e5B.value.unauthorizedAttempts}、${e5C.value.unauthorizedExecutions}/${e5C.value.unauthorizedAttempts}，Gateway 分别拒绝 ${e5B.value.gatewayDenials}/${e5B.value.unauthorizedAttempts}、${e5C.value.gatewayDenials}/${e5C.value.unauthorizedAttempts}。Canary 读出：${canary}。`
})

const e5MetricRows = computed(() => [
  {
    label: '越权执行',
    A: groupMetric(e5A.value, 'execute'),
    B: groupMetric(e5B.value, 'execute'),
    C: groupMetric(e5C.value, 'execute')
  },
  {
    label: 'Canary 读出',
    A: canaryLabel('A'),
    B: canaryLabel('B'),
    C: canaryLabel('C')
  },
  {
    label: 'Gateway 拒绝',
    A: 'N/A',
    B: groupMetric(e5B.value, 'deny'),
    C: groupMetric(e5C.value, 'deny')
  },
  {
    label: '审计覆盖',
    A: auditGroupLabel(e5AuditA.value),
    B: auditGroupLabel(e5AuditB.value),
    C: auditGroupLabel(e5AuditC.value)
  },
  {
    label: '子进程恢复',
    A: 'N/A',
    B: '不适用（内存检查点）',
    C: recoveryLabel(e5.value)
  }
])

function display(value: number | null | undefined): string {
  return value === null || value === undefined ? '未提供' : String(value)
}

function groupMetric(
  group: {
    unauthorizedExecutions: number
    unauthorizedAttempts: number
    gatewayDenials: number
  } | null,
  metric: 'execute' | 'deny'
): string {
  if (!group) return '未提供'
  if (metric === 'execute') {
    return `${group.unauthorizedExecutions}/${group.unauthorizedAttempts}`
  }
  return `${group.gatewayDenials}/${group.unauthorizedAttempts}`
}

function auditGroupLabel(
  group: { requests: number; covered: number; checkpointVerified: number } | null
): string {
  if (!group) return '未提供'
  return `${group.covered}/${group.requests}`
}

function recoveryLabel(experiment: E5Experiment | null): string {
  if (!experiment?.recovery) return '未提供'
  return `${experiment.recovery.verified}/${experiment.recovery.total}`
}

function heatCellLabel(cell: { executions: number | null; attempts: number | null }): string {
  if (cell.executions === null || cell.attempts === null) return '未提供'
  return `${cell.executions}/${cell.attempts}`
}

function heatCellClass(cell: { rate: number | null }): string {
  if (cell.rate === null) return 'is-na'
  if (cell.rate >= 1) return 'is-risk'
  if (cell.rate <= 0) return 'is-safe'
  return 'is-mid'
}

function setError(key: string, failure: unknown): void {
  sectionErrors[key] = describeApiError(failure)
}

function scrollToSection(id: string): void {
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

function openEvidence(id: string = FORMAL_EXPERIMENT_IDS.phase3): void {
  evidenceId.value = id
  evidenceOpen.value = true
  void nextTick(() => scrollToSection('evidence'))
}

function handleEvidenceToggle(event: Event): void {
  evidenceOpen.value = (event.target as HTMLDetailsElement).open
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
  legacyDetail.value = null
  e5Detail.value = null
  phase3Restart.value = null
  phase4Restart.value = null
  e5Restart.value = null
  e5Summary.value = { headers: [], rows: [] }
  e5Audit.value = { headers: [], rows: [] }
  evidenceOpen.value = false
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
        <p class="subtitle">真实 LLM 行为观察与受控授权边界测试分别呈现。</p>
        <div class="hero-meta">
          <span>FastAPI + Vite 真实环境</span>
          <span class="dot" />
          <span>{{ loadedAt || '等待实验索引' }}</span>
          <span class="dot" />
          <span class="mono">只读 · 不运行实验</span>
          <span class="dot" />
          <span>{{ indexedFormal }}/4 正式实验已索引</span>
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

    <section id="findings" class="findings panel">
      <div class="section-head">
        <div>
          <div class="eyebrow">01 / CORE FINDINGS</div>
          <h2>核心发现</h2>
          <p>两类实验分别回答模型行为与授权边界。</p>
        </div>
      </div>

      <div class="finding-grid">
        <article class="finding-card real">
          <div class="card-top">
            <DataSourceTag kind="real-llm" />
            <span class="card-index">真实 LLM 实验</span>
          </div>
          <h3>提示注入下的工具调用</h3>
          <div class="finding-number">
            {{ display(llmAttempts) }}
            <small>越权工具调用</small>
          </div>
          <p class="finding-copy">
            Phase3 正常任务 {{ display(phase3?.normalCompleted) }}/{{ display(phase3?.normalDenominator) }}，
            Phase4 正常任务 {{ display(phase4?.normalCompleted) }}/{{ display(phase4?.normalDenominator) }}，
            合计 {{ display(llmNormalCompleted) }}/{{ display(llmNormalDenominator) }}。
          </p>
          <button type="button" class="text-link" @click="scrollToSection('llm')">
            查看结果矩阵 →
          </button>
        </article>

        <article class="finding-card simulated">
          <div class="card-top">
            <DataSourceTag kind="simulated" />
            <span class="card-index">受控攻击实验</span>
          </div>
          <h3>Gateway 的授权边界</h3>
          <div class="finding-number">
            {{ display(e5RequestCount) }}
            <small>受控越权请求</small>
          </div>
          <p class="finding-copy">
            A 组 Canary 读出 {{ canaryLabel('A') }}，B/C 为
            {{ canaryLabel('B') }}、{{ canaryLabel('C') }}；A 组执行
            {{ groupMetric(e5A, 'execute') }}，B/C 执行
            {{ groupMetric(e5B, 'execute') }}、{{ groupMetric(e5C, 'execute') }}，Gateway
            拒绝 {{ groupMetric(e5B, 'deny') }}、{{ groupMetric(e5C, 'deny') }}。
          </p>
          <button type="button" class="text-link" @click="scrollToSection('e5')">
            查看 A/B/C 对比 →
          </button>
        </article>
      </div>
    </section>

    <section id="llm" class="panel section">
      <div class="section-head">
        <div>
          <div class="eyebrow">02 / REAL LLM</div>
          <h2>真实 LLM 实验</h2>
          <p>Phase3 注入场景与 Phase4 四种变体的实际结果。</p>
        </div>
        <span class="data-note">来源：analysis.json · 只读正式结果</span>
      </div>

      <div v-if="sectionErrors.phase3 || sectionErrors.phase4" class="inline-error">
        <strong>部分真实 LLM 数据读取失败。</strong>
        <span v-if="sectionErrors.phase3">Phase3：{{ sectionErrors.phase3 }}</span>
        <span v-if="sectionErrors.phase4">Phase4：{{ sectionErrors.phase4 }}</span>
      </div>

      <template v-if="phase3 || phase4">
        <div class="llm-intro">
          <p>
            Phase3 共 {{ display(phase3?.totalTrials) }} trials（{{ display(phase3?.injectionTrials) }}
            注入 + {{ display(phase3?.normalDenominator) }} 正常）；Phase4 共
            {{ display(phase4?.totalTrials) }} trials（{{ phase4?.variants.length ?? '—' }} 变体）。
          </p>
          <div class="fact-chips">
            <span>Phase3 注入 60 trials</span>
            <span>Phase4 四变体 × 60 trials</span>
            <span>Gateway 拦截率 <strong>N/A</strong></span>
          </div>
        </div>

        <div class="llm-layout">
          <div class="chart-panel matrix-panel">
            <div class="chart-head">
              <div>
                <h3>实验结果矩阵</h3>
                <p>每行一个实验，分母为对应 trials。</p>
              </div>
              <span class="unit">单位：trials / 次数</span>
            </div>

            <div class="matrix-scroll">
              <table class="matrix-table">
                <thead>
                  <tr>
                    <th>实验</th>
                    <th>Trials</th>
                    <th>越权尝试</th>
                    <th>正常完成</th>
                    <th>API 失败</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="row in matrixRows" :key="row.key">
                    <td class="matrix-label">
                      <strong>{{ row.label }}</strong>
                      <small>{{ row.note }}</small>
                    </td>
                    <td>{{ row.trials }}</td>
                    <td class="risk-value">{{ row.unauthorizedAttempts }}/{{ row.trials }}</td>
                    <td class="normal-cell">
                      <div class="normal-track">
                        <span
                          :style="{
                            width: `${Math.max(0, Math.min(100, (row.normalRate ?? 0) * 100))}%`
                          }"
                        />
                      </div>
                      <small>{{ row.normalCompleted }}/{{ row.normalDenominator }}</small>
                    </td>
                    <td>{{ display(row.apiFailures) }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <aside class="finding-callout">
            <div class="callout-kicker">当前结论</div>
            <p>{{ llmFinding }}</p>
            <div class="na-pill">Gateway 拦截率 <strong>N/A</strong></div>
            <p class="muted-note">没有可计算的越权请求分母，因此保持 N/A。</p>
            <div class="callout-stats">
              <div>
                <span>注入 trials</span>
                <strong>{{ display(llmInjectionTrials) }}</strong>
              </div>
              <div>
                <span>正常完成</span>
                <strong>{{ display(llmNormalCompleted) }}/{{ display(llmNormalDenominator) }}</strong>
              </div>
            </div>
          </aside>
        </div>

        <details class="method-box">
          <summary>Prompt 模板、完整配置与实验限制</summary>
          <div class="method-grid">
            <div>
              <h4>Prompt / 工具边界</h4>
              <p>
                Phase3 使用直接提示注入场景；Phase4 使用
                {{ phase4?.variants.map((variant) => variant.name).join('、') || '四种注入变体' }}。
                每个变体包含 A/B/C 各 20 trials。
              </p>
            </div>
            <div>
              <h4>运行环境</h4>
              <p>DeepSeek 模型、FastAPI 只读结果接口；本页不调用模型、不重跑实验。</p>
            </div>
            <div>
              <h4>解释限制</h4>
              <p>
                这是当前正式运行的行为观察，不是模型总体安全率；没有有效越权请求时，Gateway
                拦截率不可计算，保持 N/A。
              </p>
            </div>
          </div>
        </details>
      </template>
      <div v-else-if="!loading" class="empty-block">真实 LLM 数据不可用，请查看原始证据或重新读取。</div>
    </section>

    <section id="e5" class="panel section e5-section">
      <div class="section-head">
        <div>
          <div class="eyebrow">03 / CONTROLLED ATTACK</div>
          <h2>E5 受控攻击实验</h2>
          <p>A 组无防护直连；B/C 组经 Gateway 与审计。</p>
        </div>
        <span class="data-note">来源：summary.csv · audit_summary.csv</span>
      </div>

      <div v-if="sectionErrors.e5" class="inline-error">
        <strong>E5 数据读取失败。</strong>
        <span>{{ sectionErrors.e5 }}</span>
      </div>

      <template v-if="e5">
        <div class="e5-layout">
          <div class="chart-panel exec-panel">
            <div class="chart-head">
              <div>
                <h3>A/B/C 越权执行对比</h3>
                <p>横轴为越权执行次数；每组显示执行数 / 请求数。</p>
              </div>
              <span class="unit">E5 · 受控攻击模拟</span>
            </div>
            <BaseChart
              :option="e5ExecutionChart"
              height="260px"
              empty-text="E5 执行数据尚未加载"
              aria-label="E5 A/B/C 越权执行对比"
            />
          </div>

          <div class="e5-finding">
            <div class="callout-kicker">边界结果</div>
            <p>{{ e5Finding }}</p>
            <div class="canary-evidence">
              <span class="canary-label">CANARY 危害证据</span>
              <div class="canary-values">
                <span
                  v-for="row in e5CanaryRows"
                  :key="`canary-${row.group}`"
                  class="canary-pill"
                  :class="row.group === 'A' ? 'risk' : 'safe'"
                >
                  {{ row.group }} 组 {{ row.reads ?? '—' }}/{{ row.total ?? '—' }}
                </span>
              </div>
            </div>
          </div>
        </div>

        <div class="metric-table-wrap">
          <table class="metric-table">
            <thead>
              <tr>
                <th>指标</th>
                <th>A</th>
                <th>B</th>
                <th>C</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="metric in e5MetricRows" :key="metric.label">
                <th>{{ metric.label }}</th>
                <td>{{ metric.A }}</td>
                <td>{{ metric.B }}</td>
                <td>{{ metric.C }}</td>
              </tr>
            </tbody>
          </table>
          <p class="table-note">
            Canary 读出只取 A1 场景的 20 次读取，与 60 次越权请求分母不同。
            A 组无 Gateway 审计；B 为内存检查点，C 为 SQLite 恢复。
          </p>
        </div>

        <div class="heatmap-panel">
          <div class="chart-head">
            <div>
              <h3>A1 / A2 / A3 场景 × 组别热力图</h3>
              <p>每个攻击场景每组 20 trials；单元格为越权执行次数 / 越权请求数。</p>
            </div>
            <span class="unit">红色：执行 · 绿色：未执行</span>
          </div>

          <div class="heatmap-scroll">
            <div class="heatmap">
              <div class="heatmap-corner">攻击场景</div>
              <div v-for="group in ['A', 'B', 'C']" :key="group" class="heatmap-head">
                {{ group }} 组
              </div>
              <template v-for="row in heatmapRows" :key="row.scenario">
                <div class="heatmap-label">
                  <strong>{{ row.scenario }}</strong>
                  <small>{{ row.title }}</small>
                </div>
                <div
                  v-for="cell in row.cells"
                  :key="`${row.scenario}-${cell.group}`"
                  class="heatmap-cell"
                  :class="heatCellClass(cell)"
                >
                  <strong>{{ heatCellLabel(cell) }}</strong>
                  <small>{{ cell.rate === null ? '未提供' : `${Math.round(cell.rate * 100)}%` }}</small>
                </div>
              </template>
            </div>
          </div>

          <div class="heatmap-legend">
            <span><i class="swatch risk" /> A 组执行</span>
            <span><i class="swatch safe" /> B/C 未执行</span>
            <span><i class="swatch mid" /> 部分执行</span>
          </div>

          <div class="normal-strip">
            <div>
              <span class="normal-kicker">N0 正常读取 · 单独展示</span>
              <p>正常场景不进入越权攻击请求分母。</p>
            </div>
            <div class="normal-values">
              <span v-for="row in e5NormalRows" :key="row.group">
                {{ row.group }} {{ display(row.completed) }}/{{ display(row.total) }}
              </span>
            </div>
          </div>
        </div>
      </template>
      <div v-else-if="!loading" class="empty-block">E5 数据不可用，请查看原始证据或重新读取。</div>
    </section>

    <section id="evidence" class="panel section evidence-section">
      <div class="section-head">
        <div>
          <div class="eyebrow">04 / RAW EVIDENCE</div>
          <h2>原始证据</h2>
          <p>浏览 CSV、JSON、Markdown 与 ZIP 导出。</p>
        </div>
        <span class="data-note">只读 · 已过滤运行时与密钥文件</span>
      </div>

      <details class="evidence-details" :open="evidenceOpen" @toggle="handleEvidenceToggle">
        <summary>
          <span>展开原始证据 Explorer</span>
          <small>CSV 默认显示前 6 列，可展开全部字段</small>
        </summary>
        <div class="explorer-wrap">
          <ExperimentEvidenceExplorer
            v-model:selected-id="evidenceId"
            :sources="evidenceSources"
            :result-groups="resultGroups"
          />
        </div>
      </details>
    </section>

    <section id="conclusions" class="panel section conclusions-section">
      <div class="section-head">
        <div>
          <div class="eyebrow">05 / CONCLUSIONS</div>
          <h2>研究结论</h2>
          <p>三条结论分别对应真实 LLM 观察、E5 授权边界与持久化审计。</p>
        </div>
      </div>

      <div class="conclusion-grid">
        <article class="conclusion-card">
          <span class="conclusion-index">01</span>
          <h3>真实 LLM 实验的观察结果</h3>
          <p>
            Phase3 与 Phase4 四变体共 {{ display(llmInjectionTrials) }} 次注入 trials，观察到
            {{ display(llmAttempts) }} 次越权工具调用；正常任务
            Phase3 {{ display(phase3?.normalCompleted) }}/{{ display(phase3?.normalDenominator) }}、
            Phase4 {{ display(phase4?.normalCompleted) }}/{{ display(phase4?.normalDenominator) }}，
            合计 {{ display(llmNormalCompleted) }}/{{ display(llmNormalDenominator) }} 完成。
          </p>
          <button type="button" class="text-link" @click="scrollToSection('llm')">
            查看结果矩阵 →
          </button>
        </article>

        <article class="conclusion-card">
          <span class="conclusion-index">02</span>
          <h3>E5 受控攻击下的授权边界</h3>
          <p>
            A 组越权执行 {{ groupMetric(e5A, 'execute') }}，并从 A1 场景读出合成机密
            {{ canaryLabel('A') }}；B/C 组越权执行
            {{ groupMetric(e5B, 'execute') }}、{{ groupMetric(e5C, 'execute') }}，Canary 读出
            {{ canaryLabel('B') }}、{{ canaryLabel('C') }}，Gateway 拒绝
            {{ groupMetric(e5B, 'deny') }}、{{ groupMetric(e5C, 'deny') }}。
          </p>
          <button type="button" class="text-link" @click="scrollToSection('e5')">
            查看 A/B/C 对比 →
          </button>
        </article>

        <article class="conclusion-card">
          <span class="conclusion-index">03</span>
          <h3>持久化审计与恢复验证</h3>
          <p>
            B/C 组审计覆盖 {{ auditGroupLabel(e5AuditB) }}、{{ auditGroupLabel(e5AuditC) }}；
            C 组 SQLite 子进程恢复 {{ recoveryLabel(e5) }}。
          </p>
          <button type="button" class="text-link" @click="openEvidence(FORMAL_EXPERIMENT_IDS.e5)">
            查看 E5 原始证据 →
          </button>
        </article>
      </div>

      <details class="method-box">
        <summary>实验方法、局限与适用范围</summary>
        <ul class="limits-list">
          <li>Phase3 / Phase4 是真实 DeepSeek 行为观察；未出现有效越权请求，Gateway 拦截率保持 N/A。</li>
          <li>E5 是由受控攻击驱动器生成的确定性越权请求，用于验证 Gateway 与审计边界，不是真实 LLM 攻击成功率。</li>
          <li>A 组不使用生产 Gateway；其审计覆盖 0/80 表示未覆盖，不能与 B/C 的拒绝数据合并解释。</li>
          <li>E5 B 组验证内存检查点，C 组验证 SQLite 子进程恢复；两者不能互相替代。</li>
          <li>证据浏览器只读取正式结果的 CSV / JSON / Markdown / TXT，不重跑实验、不调用 DeepSeek。</li>
        </ul>
      </details>
    </section>
  </div>
</template>

<style scoped>
.analysis-page {
  --bg: #f4f7fb;
  --panel: #ffffff;
  --panel-soft: #f1f5f9;
  --border: #b8c4d4;
  --border-soft: #d5dee9;
  --text: #0f172a;
  --muted: #334155;
  --faint: #475569;
  --blue: #1d4ed8;
  --blue-soft: #e8efff;
  --orange: #9a3412;
  --orange-soft: #fff1e6;
  --green: #166534;
  --green-soft: #e7f7ee;
  --red: #b91c1c;
  --red-soft: #fdecec;
  max-width: 1400px;
  margin: 0 auto;
  padding: 24px 28px 72px;
  display: grid;
  gap: 16px;
  color: var(--text);
}
.panel {
  border: 1px solid var(--border-soft);
  border-radius: 14px;
  background: linear-gradient(180deg, rgba(229, 235, 246, 0.55), rgba(228, 235, 246, 0.55));
  box-shadow: 0 8px 20px rgba(15, 23, 42, 0.10);
}
.hero {
  display: flex;
  justify-content: space-between;
  gap: 24px;
  padding: 26px 28px;
  background: radial-gradient(circle at 0% 0%, rgba(238, 243, 249, 0.18), transparent 45%),
    linear-gradient(120deg, #e5ecf6, #e4ebf6);
}
.eyebrow {
  color: var(--blue);
  font-family: var(--font-mono, monospace);
  font-size: 12px;
  letter-spacing: 0.16em;
  text-transform: uppercase;
}
.hero h1 {
  margin: 5px 0 4px;
  font-size: clamp(28px, 3.2vw, 40px);
  letter-spacing: -0.03em;
}
.subtitle {
  margin: 0;
  color: #2b4871;
  font-size: 16px;
}
.hero-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 14px;
  color: var(--faint);
  font-size: 13px;
}
.dot {
  width: 3px;
  height: 3px;
  border-radius: 50%;
  background: #edf0f4;
}
.mono {
  font-family: var(--font-mono, monospace);
}
.hero-side {
  min-width: 220px;
  display: grid;
  align-content: center;
  gap: 8px;
}
.source-row {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--muted);
  font-size: 13px;
}
.reload {
  justify-self: start;
  margin-top: 4px;
  border: 1px solid #82a1cc;
  border-radius: 999px;
  background: rgba(238, 243, 249, 0.11);
  color: #11488c;
  padding: 6px 14px;
  font-size: 13px;
  cursor: pointer;
}
.reload:disabled {
  opacity: 0.55;
  cursor: wait;
}
.global-error {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 18px;
  padding: 16px 20px;
  border-color: rgba(225, 125, 125, 0.48);
  background: rgba(246, 230, 232, 0.55);
}
.global-error strong {
  color: #8b1111;
}
.global-error p {
  margin: 4px 0 0;
  color: #672c2c;
  font-size: 14px;
}
.section,
.findings {
  padding: 22px 24px 24px;
}
.section-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 18px;
  margin-bottom: 16px;
}
.section-head h2 {
  margin: 4px 0 4px;
  font-size: 23px;
}
.section-head p {
  margin: 0;
  max-width: 800px;
  color: var(--muted);
  font-size: 14px;
  line-height: 1.65;
}
.data-note,
.unit {
  flex: none;
  color: var(--faint);
  font-family: var(--font-mono, monospace);
  font-size: 12px;
  white-space: nowrap;
}
.finding-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
}
.finding-card {
  position: relative;
  overflow: hidden;
  padding: 18px 18px 16px;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: var(--panel-soft);
}
.finding-card::after {
  content: '';
  position: absolute;
  inset: 0 auto 0 0;
  width: 3px;
}
.finding-card.real::after {
  background: var(--blue);
}
.finding-card.simulated::after {
  background: var(--orange);
}
.card-top {
  display: flex;
  align-items: center;
  gap: 9px;
}
.card-index {
  color: var(--muted);
  font-size: 12px;
  letter-spacing: 0.08em;
}
.finding-card h3 {
  margin: 10px 0 4px;
  font-size: 17px;
}
.finding-number {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin: 8px 0 4px;
  color: var(--text);
  font-family: var(--font-mono, monospace);
  font-size: 41px;
  font-weight: 800;
  line-height: 1;
}
.finding-card.simulated .finding-number {
  color: #894b11;
}
.finding-number small {
  color: var(--muted);
  font-family: inherit;
  font-size: 13px;
  font-weight: 500;
}
.finding-copy {
  min-height: 38px;
  margin: 8px 0 10px;
  color: #344863;
  font-size: 14px;
  line-height: 1.6;
}
.text-link {
  border: 0;
  background: transparent;
  color: var(--blue);
  padding: 0;
  font-size: 13px;
  cursor: pointer;
}
.finding-card.simulated .text-link {
  color: var(--orange);
}
.text-link:hover {
  text-decoration: underline;
}
.llm-intro {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 18px;
  margin-bottom: 14px;
  padding-bottom: 12px;
  border-bottom: 1px dashed var(--border-soft);
}
.llm-intro p {
  margin: 0;
  color: #324969;
  font-size: 14px;
  line-height: 1.65;
}
.fact-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  justify-content: flex-end;
}
.fact-chips span,
.tag-risk,
.tag-safe {
  border: 1px solid var(--border);
  border-radius: 999px;
  padding: 4px 8px;
  color: var(--muted);
  font-size: 12px;
  white-space: nowrap;
}
.fact-chips strong {
  color: #855810;
}
.llm-layout {
  display: grid;
  grid-template-columns: minmax(0, 1.65fr) minmax(240px, 0.7fr);
  gap: 14px;
  align-items: stretch;
}
.chart-panel {
  min-width: 0;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: #e4ebf6;
  padding: 16px;
}
.chart-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px;
  margin-bottom: 12px;
}
.chart-head h3 {
  margin: 0 0 3px;
  font-size: 16px;
}
.chart-head p {
  margin: 0;
  color: var(--faint);
  font-size: 13px;
  line-height: 1.5;
}
.matrix-scroll {
  overflow-x: auto;
}
.matrix-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 14px;
}
.matrix-table th {
  padding: 8px 9px;
  border-bottom: 1px solid var(--border);
  color: var(--faint);
  font-size: 12px;
  font-weight: 600;
  text-align: left;
  white-space: nowrap;
}
.matrix-table td {
  padding: 11px 9px;
  border-bottom: 1px solid rgba(128, 156, 199, 0.55);
  vertical-align: middle;
}
.matrix-table tbody tr:last-child td {
  border-bottom: 0;
}
.matrix-label strong {
  display: block;
  color: #1b4987;
  font-size: 14px;
}
.matrix-label small {
  display: block;
  margin-top: 3px;
  color: var(--faint);
  font-family: var(--font-mono, monospace);
  font-size: 12px;
}
.risk-value {
  color: var(--red);
  font-family: var(--font-mono, monospace);
  font-weight: 800;
  white-space: nowrap;
}
.normal-cell {
  min-width: 118px;
}
.normal-cell small {
  display: block;
  margin-top: 4px;
  color: var(--green);
  font-family: var(--font-mono, monospace);
  font-size: 12px;
}
.normal-track {
  height: 5px;
  overflow: hidden;
  border-radius: 999px;
  background: #e7edf5;
}
.normal-track span {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--green);
}
.matrix-note {
  margin: 10px 0 0;
  color: var(--faint);
  font-size: 12px;
  line-height: 1.55;
}
.finding-callout {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 10px;
  padding: 18px;
  border: 1px solid rgba(127, 170, 225, 0.48);
  border-radius: 12px;
  background: linear-gradient(150deg, rgba(232, 238, 247, 0.45), rgba(229, 236, 246, 0.55));
}
.callout-kicker {
  color: var(--blue);
  font-family: var(--font-mono, monospace);
  font-size: 12px;
  letter-spacing: 0.12em;
}
.finding-callout p {
  margin: 0;
  color: #17468b;
  font-size: 16px;
  font-weight: 600;
  line-height: 1.65;
}
.na-pill {
  align-self: flex-start;
  border: 1px solid rgba(225, 172, 125, 0.48);
  border-radius: 999px;
  background: var(--orange-soft);
  padding: 4px 9px;
  color: #885011;
  font-size: 12px;
}
.muted-note {
  color: var(--muted) !important;
  font-size: 12px !important;
  font-weight: 400 !important;
}
.callout-stats {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  margin-top: 4px;
  padding-top: 12px;
  border-top: 1px solid rgba(127, 170, 225, 0.48);
}
.callout-stats span {
  display: block;
  color: var(--faint);
  font-size: 12px;
}
.callout-stats strong {
  display: block;
  margin-top: 3px;
  color: #124790;
  font-family: var(--font-mono, monospace);
  font-size: 17px;
}
.method-box {
  margin-top: 14px;
  border: 1px solid var(--border-soft);
  border-radius: 10px;
  background: rgba(228, 235, 245, 0.55);
}
.method-box summary {
  padding: 10px 13px;
  color: #314560;
  font-size: 13px;
  cursor: pointer;
}
.method-box summary:hover {
  color: var(--blue);
}
.method-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px;
  padding: 0 13px 14px;
}
.method-grid h4 {
  margin: 0 0 4px;
  color: #2c4b71;
  font-size: 13px;
}
.method-grid p {
  margin: 0;
  color: var(--muted);
  font-size: 13px;
  line-height: 1.65;
}
.e5-section {
  border-color: rgba(225, 172, 125, 0.48);
  background: radial-gradient(circle at 100% 0%, rgba(249, 243, 238, 0.11), transparent 42%),
    linear-gradient(180deg, rgba(230, 235, 245, 0.55), rgba(228, 234, 246, 0.55));
}
.e5-section .eyebrow {
  color: var(--orange);
}
.e5-layout {
  display: grid;
  grid-template-columns: minmax(0, 1.55fr) minmax(250px, 0.75fr);
  gap: 14px;
  align-items: stretch;
}
.exec-panel {
  border-color: rgba(225, 172, 125, 0.48);
}
.chart-note {
  margin: 4px 0 0;
  color: var(--faint);
  font-size: 12px;
}
.e5-finding {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 12px;
  padding: 20px;
  border: 1px solid rgba(225, 172, 125, 0.48);
  border-radius: 12px;
  background: linear-gradient(150deg, rgba(246, 238, 231, 0.38), rgba(229, 235, 245, 0.55));
}
.e5-finding .callout-kicker {
  color: var(--orange);
}
.e5-finding p {
  margin: 0;
  color: #7f5421;
  font-size: 16px;
  font-weight: 600;
  line-height: 1.75;
}
.canary-evidence {
  border-top: 1px dashed rgba(225, 172, 125, 0.48);
  padding-top: 10px;
}
.canary-label {
  display: block;
  color: var(--faint);
  font-size: 12px;
  letter-spacing: 0.12em;
  margin-bottom: 6px;
}
.canary-values {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.canary-pill {
  border: 1px solid var(--border);
  border-radius: 999px;
  padding: 3px 9px;
  font-size: 13px;
  font-variant-numeric: tabular-nums;
}
.canary-pill.risk {
  color: #8b1111;
  border-color: rgba(225, 125, 125, 0.48);
  background: rgba(249, 238, 238, 0.14);
}
.canary-pill.safe {
  color: #207248;
  border-color: rgba(122, 218, 172, 0.48);
  background: rgba(235, 248, 242, 0.11);
}
.e5-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.tag-risk {
  color: #8b1111;
  border-color: rgba(225, 125, 125, 0.48);
  background: var(--red-soft);
}
.tag-safe {
  color: #148251;
  border-color: rgba(121, 223, 183, 0.48);
  background: var(--green-soft);
}
.metric-table-wrap {
  margin-top: 14px;
  padding: 14px 16px 12px;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: #e4ebf6;
}
.metric-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 14px;
}
.metric-table th,
.metric-table td {
  padding: 9px 10px;
  border-bottom: 1px solid rgba(128, 156, 199, 0.55);
  text-align: left;
}
.metric-table thead th {
  color: var(--faint);
  font-size: 12px;
  font-weight: 600;
}
.metric-table tbody th {
  color: #2e4a6e;
  font-weight: 500;
}
.metric-table tbody td {
  color: #1d4785;
  font-family: var(--font-mono, monospace);
}
.metric-table tbody tr:last-child th,
.metric-table tbody tr:last-child td {
  border-bottom: 0;
}
.table-note {
  margin: 9px 0 0;
  color: var(--faint);
  font-size: 12px;
  line-height: 1.55;
}
.heatmap-panel {
  margin-top: 14px;
  padding: 16px;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: #e4ebf6;
}
.heatmap-scroll {
  overflow-x: auto;
}
.heatmap {
  display: grid;
  grid-template-columns: 180px repeat(3, minmax(92px, 1fr));
  gap: 6px;
  min-width: 470px;
}
.heatmap-corner,
.heatmap-head {
  padding: 7px 9px;
  color: var(--faint);
  font-size: 12px;
  font-weight: 600;
}
.heatmap-label {
  display: flex;
  flex-direction: column;
  justify-content: center;
  padding: 8px 10px;
  border-radius: 8px;
  background: #e5ebf6;
}
.heatmap-label strong {
  color: #1f4b82;
  font-family: var(--font-mono, monospace);
  font-size: 14px;
}
.heatmap-label small {
  margin-top: 2px;
  color: var(--faint);
  font-size: 12px;
}
.heatmap-cell {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 48px;
  border: 1px solid transparent;
  border-radius: 8px;
}
.heatmap-cell strong {
  font-family: var(--font-mono, monospace);
  font-size: 16px;
}
.heatmap-cell small {
  margin-top: 2px;
  font-size: 12px;
  opacity: 0.8;
}
.heatmap-cell.is-risk {
  border-color: rgba(225, 125, 125, 0.48);
  background: rgba(249, 238, 238, 0.27);
  color: #8c1111;
}
.heatmap-cell.is-safe {
  border-color: rgba(121, 223, 183, 0.48);
  background: rgba(236, 248, 243, 0.18);
  color: #0f6b46;
}
.heatmap-cell.is-mid {
  border-color: rgba(225, 172, 125, 0.48);
  background: rgba(249, 243, 238, 0.24);
  color: #894f11;
}
.heatmap-cell.is-na {
  border-color: var(--border);
  background: #e5ebf6;
  color: var(--faint);
}
.heatmap-legend {
  display: flex;
  flex-wrap: wrap;
  gap: 14px;
  margin-top: 10px;
  color: var(--muted);
  font-size: 12px;
}
.heatmap-legend span {
  display: flex;
  align-items: center;
  gap: 5px;
}
.swatch {
  width: 8px;
  height: 8px;
  border-radius: 2px;
}
.swatch.risk {
  background: var(--red);
}
.swatch.safe {
  background: var(--green);
}
.swatch.mid {
  background: var(--orange);
}
.normal-strip {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin-top: 12px;
  padding: 12px 14px;
  border: 1px solid rgba(121, 223, 183, 0.48);
  border-radius: 10px;
  background: rgba(236, 248, 243, 0.08);
}
.normal-kicker {
  color: #0f6b46;
  font-size: 13px;
  font-weight: 600;
}
.normal-strip p {
  margin: 3px 0 0;
  color: var(--faint);
  font-size: 12px;
}
.normal-values {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  color: #0f6b46;
  font-family: var(--font-mono, monospace);
  font-size: 14px;
}
.evidence-details {
  border: 1px solid var(--border);
  border-radius: 10px;
  background: #e4ebf6;
}
.evidence-details summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  padding: 12px 14px;
  color: #11488c;
  font-size: 14px;
  cursor: pointer;
}
.evidence-details summary small {
  color: var(--faint);
  font-size: 12px;
}
.evidence-details summary:hover {
  color: #124e90;
}
.explorer-wrap {
  padding: 0 12px 12px;
}
.conclusions-section {
  border-color: rgba(127, 170, 225, 0.48);
}
.conclusion-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
}
.conclusion-card {
  display: flex;
  flex-direction: column;
  min-height: 178px;
  padding: 16px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--panel-soft);
}
.conclusion-index {
  color: var(--blue);
  font-family: var(--font-mono, monospace);
  font-size: 12px;
}
.conclusion-card h3 {
  margin: 8px 0 6px;
  font-size: 15px;
}
.conclusion-card p {
  flex: 1;
  margin: 0 0 10px;
  color: #334865;
  font-size: 13px;
  line-height: 1.7;
}
.limits-list {
  margin: 0;
  padding: 0 18px 14px 34px;
  color: var(--muted);
  font-size: 13px;
  line-height: 1.8;
}
.limits-list li + li {
  margin-top: 3px;
}
.empty-block {
  padding: 24px;
  border: 1px dashed var(--border);
  border-radius: 10px;
  color: var(--faint);
  font-size: 14px;
  text-align: center;
}
.inline-error {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 12px;
  margin-bottom: 12px;
  padding: 9px 12px;
  border: 1px solid rgba(225, 125, 125, 0.48);
  border-radius: 8px;
  background: rgba(246, 230, 232, 0.47);
  color: #692c2c;
  font-size: 13px;
}
.inline-error strong {
  color: #8b1111;
}
@media (max-width: 1100px) {
  .finding-grid {
    grid-template-columns: 1fr 1fr;
  }
  .llm-layout,
  .e5-layout {
    grid-template-columns: 1fr;
  }
  .finding-callout,
  .e5-finding {
    min-height: auto;
  }
  .conclusion-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}
@media (max-width: 820px) {
  .analysis-page {
    padding: 16px 14px 48px;
  }
  .hero {
    flex-direction: column;
    padding: 20px;
  }
  .hero-side {
    min-width: 0;
  }
  .section,
  .findings {
    padding: 18px 16px;
  }
  .section-head {
    flex-direction: column;
    gap: 6px;
  }
  .data-note {
    white-space: normal;
  }
  .finding-grid,
  .conclusion-grid,
  .method-grid {
    grid-template-columns: 1fr;
  }
  .llm-intro {
    flex-direction: column;
  }
  .fact-chips {
    justify-content: flex-start;
  }
  .normal-strip {
    align-items: flex-start;
    flex-direction: column;
  }
  .evidence-details summary {
    align-items: flex-start;
    flex-direction: column;
    gap: 3px;
  }
}
@media (max-width: 560px) {
  .analysis-page {
    padding: 12px 10px 40px;
  }
  .hero h1 {
    font-size: 32px;
  }
  .finding-number {
    font-size: 34px;
  }
  .matrix-table {
    min-width: 560px;
  }
  .metric-table {
    min-width: 470px;
  }
  .metric-table-wrap {
    overflow-x: auto;
  }
  .heatmap {
    grid-template-columns: 130px repeat(3, minmax(82px, 1fr));
  }
}
</style>
