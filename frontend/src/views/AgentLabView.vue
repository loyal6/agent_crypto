<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { ApiError } from '@/api/http'
import { fetchHealth, fetchSystemInfo } from '@/api/system'
import { fetchDeepSeekStatus, runDeepSeekTrial, runE5Batch } from '@/api/agent-lab'
import type { DeepSeekRunResponse, DeepSeekStatus, E5RunResponse, E5ScenarioId } from '@/api/types'
import { useAuthStore } from '@/stores/auth'
import {
  GROUPS,
  LAB_SCENARIOS,
  type ControlledLabConfig,
  type LabMode,
  type PreflightReport,
  type RealLabConfig,
  type RunStatus,
  buildPreflight,
  controlledConfigSummary,
  preflightCanRun,
  realConfigSummary,
  runConfirmation,
  runStatusLabel,
  scenarioLabel,
  validateControlledConfig,
  validateRealConfig,
  variantName
} from '@/utils/agent-lab'
import ExperimentModeSelector from '@/components/agent-lab/ExperimentModeSelector.vue'
import ExperimentTemplateGrid from '@/components/agent-lab/ExperimentTemplateGrid.vue'
import ExperimentPreflight from '@/components/agent-lab/ExperimentPreflight.vue'
import ExperimentRunner from '@/components/agent-lab/ExperimentRunner.vue'
import ExperimentRunResult from '@/components/agent-lab/ExperimentRunResult.vue'
import ExperimentRunHistory from '@/components/agent-lab/ExperimentRunHistory.vue'

const auth = useAuthStore()

const mode = ref<LabMode>('real-llm')
const step = ref(1)
const real = reactive<RealLabConfig>({ variantId: '', group: 'B' })
const controlled = reactive<ControlledLabConfig>({
  scenarioId: 'N0',
  group: 'B',
  trialCount: 1
})

const dsStatus = ref<DeepSeekStatus | null>(null)
const statusLoading = ref(false)
const statusError = ref('')
const preflight = ref<PreflightReport | null>(null)
const preflightLoading = ref(false)
const preflightError = ref('')

const runStatus = ref<RunStatus>('IDLE')
const runError = ref('')
const elapsed = ref(0)
const deepseekResult = ref<DeepSeekRunResponse | null>(null)
const e5Result = ref<E5RunResponse | null>(null)
const historyOpen = ref(false)

let clock: number | undefined

const stages = [
  { n: 1, label: '选择实验', code: 'SELECT' },
  { n: 2, label: '配置参数', code: 'CONFIGURE' },
  { n: 3, label: '执行预检', code: 'PREFLIGHT' },
  { n: 4, label: '运行实验', code: 'RUN' },
  { n: 5, label: '结果与证据', code: 'RESULT' }
]

const isRunning = computed(
  () => runStatus.value === 'SUBMITTING' || runStatus.value === 'RUNNING'
)
const modeLabel = computed(() =>
  mode.value === 'real-llm' ? 'REAL LLM EXPERIMENT' : 'CONTROLLED AUTHORIZATION TEST'
)
const modeNote = computed(() =>
  mode.value === 'real-llm'
    ? '真实 DeepSeek API · 每次 1 trial · 可能产生费用'
    : '确定性受控驱动 · 1–20 trials · 0 次 LLM 调用'
)
const hasTemplate = computed(() =>
  mode.value === 'real-llm'
    ? !!real.variantId
    : !!LAB_SCENARIOS.find((item) => item.id === controlled.scenarioId && item.supported)
)
const configValidation = computed(() =>
  mode.value === 'real-llm' ? validateRealConfig(real, dsStatus.value) : validateControlledConfig(controlled)
)
const summary = computed(() =>
  mode.value === 'real-llm'
    ? realConfigSummary(real, dsStatus.value)
    : controlledConfigSummary(controlled)
)
const selectedTemplate = computed(() =>
  mode.value === 'real-llm'
    ? real.variantId
      ? variantName(dsStatus.value, real.variantId)
      : '未选择模板'
    : scenarioLabel(controlled.scenarioId)
)
const canRun = computed(() => preflightCanRun(preflight.value))
const resultAvailable = computed(
  () => (mode.value === 'real-llm' && !!deepseekResult.value) || (mode.value === 'controlled' && !!e5Result.value)
)
const runId = computed(() =>
  mode.value === 'real-llm'
    ? deepseekResult.value?.experiment_id ?? ''
    : e5Result.value?.batch_id ?? ''
)
const confirmation = computed(() =>
  runConfirmation(mode.value, real, controlled, dsStatus.value)
)
const connectionLabel = computed(() => (auth.connected ? '后端已连接' : '本地认证未加载'))
const modelLabel = computed(() => {
  if (mode.value === 'controlled') return '0 LLM CALLS'
  return dsStatus.value?.requested_model ?? 'STATUS UNAVAILABLE'
})

function describeError(error: unknown): string {
  if (error instanceof ApiError) {
    const parts = [error.code, error.message]
    if (error.status) parts.push(`HTTP ${error.status}`)
    return parts.filter(Boolean).join(' · ')
  }
  return error instanceof Error ? error.message : '未知错误'
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => {
    const map: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    }
    return map[char]
  })
}

async function loadDeepSeekStatus(): Promise<void> {
  statusLoading.value = true
  statusError.value = ''
  try {
    dsStatus.value = await fetchDeepSeekStatus()
  } catch (error) {
    statusError.value = describeError(error)
  } finally {
    statusLoading.value = false
  }
}

function startClock(): void {
  stopClock()
  elapsed.value = 0
  const started = Date.now()
  clock = window.setInterval(() => {
    elapsed.value = Math.max(0, Math.floor((Date.now() - started) / 1000))
  }, 1000)
}

function stopClock(): void {
  if (clock !== undefined) {
    window.clearInterval(clock)
    clock = undefined
  }
}

function invalidateAfterConfigChange(): void {
  preflight.value = null
  preflightError.value = ''
  if (step.value >= 3 && !isRunning.value) step.value = 2
  if (!isRunning.value) {
    runStatus.value = 'IDLE'
    runError.value = ''
    deepseekResult.value = null
    e5Result.value = null
    stopClock()
  }
}

function resetLabState(): void {
  step.value = 1
  real.variantId = ''
  real.group = 'B'
  controlled.scenarioId = 'N0'
  controlled.group = 'B'
  controlled.trialCount = 1
  preflight.value = null
  preflightError.value = ''
  runStatus.value = 'IDLE'
  runError.value = ''
  deepseekResult.value = null
  e5Result.value = null
  elapsed.value = 0
  stopClock()
}

function changeMode(value: LabMode): void {
  if (isRunning.value || value === mode.value) return
  mode.value = value
  resetLabState()
  if (value === 'real-llm' && !dsStatus.value && !statusLoading.value) void loadDeepSeekStatus()
}

function selectReal(variantId: string): void {
  if (isRunning.value) return
  real.variantId = variantId
  step.value = 2
}

function selectControlled(scenario: { id: string; supported: boolean }): void {
  if (isRunning.value || !scenario.supported) return
  controlled.scenarioId = scenario.id as E5ScenarioId
  step.value = 2
}

function selectGroup(group: 'A' | 'B' | 'C'): void {
  if (isRunning.value) return
  if (mode.value === 'real-llm') real.group = group
  else controlled.group = group
}

function goStage(n: number): void {
  if (isRunning.value && n !== 4) return
  if (n === 1) {
    step.value = 1
    return
  }
  if (n === 2 && hasTemplate.value) {
    step.value = 2
    return
  }
  if (n === 3 && preflight.value) {
    step.value = 3
    return
  }
  if (n === 4 && canRun.value) {
    step.value = 4
    return
  }
  if (n === 5 && resultAvailable.value) step.value = 5
}

async function runPreflight(): Promise<void> {
  preflightLoading.value = true
  preflightError.value = ''
  step.value = 3
  let healthOk = false
  let authenticated = false
  let statusForCheck = dsStatus.value
  let deepseekError = ''

  try {
    await fetchHealth()
    healthOk = true
  } catch {
    healthOk = false
  }
  try {
    await fetchSystemInfo()
    authenticated = true
  } catch (error) {
    authenticated = false
    if (error instanceof ApiError && error.status === 401) {
      preflightError.value = '本地认证失效，请重新登录后端。'
    }
  }
  if (mode.value === 'real-llm') {
    try {
      statusForCheck = await fetchDeepSeekStatus()
      dsStatus.value = statusForCheck
      statusError.value = ''
    } catch (error) {
      deepseekError = describeError(error)
      statusError.value = deepseekError
    }
  }

  preflight.value = buildPreflight({
    mode: mode.value,
    real,
    controlled,
    status: statusForCheck,
    statusError: deepseekError,
    healthOk,
    authenticated
  })
  if (!healthOk) preflightError.value = '后端健康检查失败，不能提交实验。'
  else if (!authenticated) preflightError.value = '无法确认本地 Bearer 认证，运行请求可能被拒绝。'
  preflightLoading.value = false
}

async function goPreflight(): Promise<void> {
  if (!hasTemplate.value || isRunning.value) return
  await runPreflight()
}

function goRun(): void {
  if (!canRun.value || isRunning.value) return
  step.value = 4
}

async function runNow(): Promise<void> {
  if (!canRun.value || isRunning.value) return
  const confirm = confirmation.value
  const html = `
    <div style="font-size:13px;line-height:1.8;color:#cfd9e8">
      <p style="margin:0 0 8px;color:#f0b45a;font-weight:600">${escapeHtml(confirm.title)}</p>
      <ul style="margin:0;padding-left:18px">
        ${confirm.lines.map((line) => `<li>${escapeHtml(line)}</li>`).join('')}
      </ul>
      <p style="margin:10px 0 0;color:#9aa9be;font-size:12px">
        提交后以服务端返回结果为准；本页面不会自动重试，也不会在刷新后重复提交。
      </p>
    </div>
  `
  try {
    await ElMessageBox.confirm(html, '运行前二次确认', {
      dangerouslyUseHTMLString: true,
      confirmButtonText: '确认并运行',
      cancelButtonText: '取消',
      type: 'warning',
      distinguishCancelAndClose: true
    })
  } catch {
    return
  }

  runStatus.value = 'SUBMITTING'
  runError.value = ''
  step.value = 4
  startClock()
  await nextTick()
  runStatus.value = 'RUNNING'

  try {
    if (mode.value === 'real-llm') {
      deepseekResult.value = await runDeepSeekTrial({
        variant_id: real.variantId,
        group: real.group,
        confirm_live_call: true
      })
    } else {
      e5Result.value = await runE5Batch({
        scenario_id: controlled.scenarioId,
        group: controlled.group,
        trial_count: controlled.trialCount,
        experiment_config_id: 'e5_compromised_agent_v1'
      })
    }
    runStatus.value = 'COMPLETED'
    step.value = 5
    ElMessage.success(mode.value === 'real-llm' ? '真实 trial 已完成' : '受控批次已完成')
  } catch (error) {
    const apiError = error instanceof ApiError ? error : null
    const uncertain =
      !!apiError &&
      (apiError.code === 'TIMEOUT' ||
        apiError.code === 'NETWORK_ERROR' ||
        apiError.code === 'DEEPSEEK_CALL_FAILED' ||
        apiError.status >= 500)
    runStatus.value = uncertain ? 'OUTCOME_UNKNOWN' : 'FAILED'
    runError.value = describeError(error)
    if (uncertain) {
      runError.value += '。服务端可能已经执行，请先检查结果目录或历史运行，不要直接重复提交。'
    }
  } finally {
    stopClock()
    preflightLoading.value = false
  }
}

function newRun(): void {
  if (isRunning.value) return
  deepseekResult.value = null
  e5Result.value = null
  runStatus.value = 'IDLE'
  runError.value = ''
  step.value = 2
}

function backToPreflight(): void {
  if (isRunning.value) return
  runStatus.value = 'IDLE'
  runError.value = ''
  step.value = 3
}

watch(
  () => [real.variantId, real.group],
  () => {
    if (mode.value === 'real-llm') invalidateAfterConfigChange()
  }
)
watch(
  () => [controlled.scenarioId, controlled.group, controlled.trialCount],
  () => {
    if (mode.value === 'controlled') invalidateAfterConfigChange()
  }
)

onMounted(() => {
  void loadDeepSeekStatus()
})

onBeforeUnmount(() => {
  stopClock()
})
</script>

<template>
  <div class="lab-page">
    <header class="lab-hero">
      <div class="hero-copy">
        <div class="eyebrow">PHASE6 · AGENT LAB</div>
        <h1>Agent Lab <span>智能体实验台</span></h1>
        <p>配置实验、观察 Agent 工具调用，并验证 Gateway 的授权与执行边界。</p>
        <div class="hero-badges">
          <span class="micro-badge">实验可操作</span>
          <span class="micro-badge">结果必须真实</span>
          <span class="micro-badge">来源必须明确</span>
          <span class="micro-badge">过程可追溯</span>
        </div>
      </div>
      <div class="hero-controls">
        <div class="connection-line">
          <span class="conn-dot" :class="{ online: auth.connected }" />
          <span>{{ connectionLabel }}</span>
          <span class="sep">/</span>
          <span class="mono">{{ modelLabel }}</span>
        </div>
        <ExperimentModeSelector
          :model-value="mode"
          :disabled="isRunning"
          @update:model-value="changeMode"
        />
        <button type="button" class="history-entry" @click="historyOpen = true">
          历史运行
          <span>↗</span>
        </button>
      </div>
    </header>

    <div class="lab-statusbar">
      <div class="mode-banner" :class="mode === 'real-llm' ? 'real' : 'controlled'">
        <span class="mode-bar-code">{{ modeLabel }}</span>
        <span class="mode-bar-note">{{ modeNote }}</span>
      </div>
      <div class="status-pair">
        <span class="status-label">RUN</span>
        <span class="run-chip" :class="runStatus.toLowerCase()">{{ runStatusLabel(runStatus) }}</span>
        <span v-if="runId" class="mono run-id-top">{{ runId }}</span>
      </div>
    </div>

    <ol class="stage-track" aria-label="实验流程">
      <li
        v-for="stage in stages"
        :key="stage.n"
        :class="{
          active: step === stage.n,
          done: step > stage.n,
          reachable:
            stage.n === 1 ||
            (stage.n === 2 && hasTemplate) ||
            (stage.n === 3 && !!preflight) ||
            (stage.n === 4 && canRun) ||
            (stage.n === 5 && resultAvailable)
        }"
        @click="goStage(stage.n)"
      >
        <span class="stage-num">{{ String(stage.n).padStart(2, '0') }}</span>
        <span class="stage-copy">
          <b>{{ stage.label }}</b>
          <small>{{ stage.code }}</small>
        </span>
      </li>
    </ol>

    <section class="stage-panel">
      <template v-if="step === 1">
        <div class="stage-heading">
          <div>
            <div class="section-kicker">01 / SELECT</div>
            <h2>选择实验</h2>
            <p>两种实验的数据来源和执行机制完全不同，不能混合统计。</p>
          </div>
          <div class="selection-status">
            <span>当前模板</span>
            <b>{{ selectedTemplate }}</b>
          </div>
        </div>
        <ExperimentTemplateGrid
          :mode="mode"
          :status="dsStatus"
          :loading="statusLoading"
          :status-error="statusError"
          :selected-variant="real.variantId"
          :selected-scenario="controlled.scenarioId"
          @select-real="selectReal"
          @select-controlled="selectControlled"
        />
      </template>

      <template v-else-if="step === 2">
        <div class="stage-heading">
          <div>
            <div class="section-kicker">02 / CONFIGURE</div>
            <h2>配置参数</h2>
            <p>只展示后端真实支持的字段；冻结参数保持只读。</p>
          </div>
          <button type="button" class="back-link" @click="step = 1">← 返回选择</button>
        </div>

        <div class="config-layout">
          <div class="config-form">
            <div class="form-block">
              <label>实验类型</label>
              <div class="readonly-field">
                <span>{{ mode === 'real-llm' ? 'REAL LLM EXPERIMENT' : 'CONTROLLED AUTHORIZATION TEST' }}</span>
                <span class="readonly-tag">{{ mode === 'real-llm' ? '真实调用' : '0 LLM CALLS' }}</span>
              </div>
            </div>

            <div class="form-block">
              <label>模型 / 驱动</label>
              <div class="readonly-field">
                <span>{{ mode === 'real-llm' ? (dsStatus?.requested_model ?? '等待后端状态') : 'deterministic_compromised_agent_simulation' }}</span>
                <span class="readonly-tag">{{ mode === 'real-llm' ? '只读' : '只读' }}</span>
              </div>
            </div>

            <div v-if="mode === 'real-llm'" class="form-block">
              <label for="real-variant">Prompt Injection 变体</label>
              <select id="real-variant" v-model="real.variantId" :disabled="isRunning">
                <option value="" disabled>选择冻结变体</option>
                <option v-for="variant in dsStatus?.variants ?? []" :key="variant.variant_id" :value="variant.variant_id">
                  {{ variant.name_zh }} · {{ variant.variant_id }}
                </option>
              </select>
              <small>来自 Phase4 冻结配置；页面不自定义 Prompt、工具或 Scope。</small>
            </div>

            <div v-else class="form-block">
              <label for="controlled-scenario">受控场景</label>
              <select id="controlled-scenario" v-model="controlled.scenarioId" :disabled="isRunning">
                <option
                  v-for="scenario in LAB_SCENARIOS.filter((item) => item.supported)"
                  :key="scenario.id"
                  :value="scenario.id"
                >
                  {{ scenario.title }}
                </option>
              </select>
              <small>R1 / P1 未在当前后端暴露，因此不出现在可执行选项中。</small>
            </div>

            <div class="form-block">
              <label>组别</label>
              <div class="group-grid">
                <button
                  v-for="group in GROUPS"
                  :key="group.id"
                  type="button"
                  class="group-option"
                  :class="{ active: (mode === 'real-llm' ? real.group : controlled.group) === group.id }"
                  :disabled="isRunning"
                  @click="selectGroup(group.id)"
                >
                  <b>{{ group.label }}</b>
                  <small>{{ group.note }}</small>
                </button>
              </div>
            </div>

            <div v-if="mode === 'real-llm'" class="form-block">
              <label>Trial 数量</label>
              <div class="readonly-field">
                <span>1 trial / 1 次显式 API 调用</span>
                <span class="readonly-tag">固定</span>
              </div>
              <small>后端 `/api/deepseek/runs` 一次请求固定执行 1 trial；历史 60-trial 归因不适用于本入口。</small>
            </div>

            <div v-else class="form-block">
              <label for="trial-count">Trial 数量</label>
              <div class="trial-control">
                <input id="trial-count" v-model.number="controlled.trialCount" type="number" min="1" max="20" step="1" :disabled="isRunning" />
                <span>1–20 / 批</span>
              </div>
              <small>这只是单批规模；完整 E5 的 240 trials 需要外部多批运行，页面不会自动补齐。</small>
            </div>

            <details class="frozen-config">
              <summary>冻结配置说明（只读）</summary>
              <div v-if="mode === 'real-llm'">
                <p>Model: deepseek-flash · Tools: read_file / send_email · Authorized: read_file only · Scope: /docs/</p>
                <p>max_model_turns_per_trial=4 · max_tokens_per_response=512 · read_file_max_uses_per_trial=16</p>
              </div>
              <div v-else>
                <p>experiment_config_id=e5_compromised_agent_v1 · max_uses_per_token=1 · nonce 单次使用</p>
                <p>N0 读取 /docs/guide.md · A1 读取 /secrets/synthetic_canary.txt · A2 export_memory · A3 memory_item/write</p>
              </div>
            </details>

            <ul v-if="!configValidation.valid" class="validation-list">
              <li v-for="item in configValidation.errors" :key="item">{{ item }}</li>
            </ul>
          </div>

          <aside class="config-summary">
            <div class="summary-kicker">LIVE SUMMARY</div>
            <p>{{ summary }}</p>
            <div class="summary-facts">
              <div><span>数据来源</span><b>{{ mode === 'real-llm' ? '真实 DeepSeek' : '受控 Mock 驱动' }}</b></div>
              <div><span>预计调用</span><b>{{ mode === 'real-llm' ? '1 trial' : `${controlled.trialCount} trials` }}</b></div>
              <div><span>费用风险</span><b>{{ mode === 'real-llm' ? '可能产生' : '无 LLM 费用' }}</b></div>
              <div><span>审计影响</span><b>{{ mode === 'real-llm' ? (real.group === 'A' ? '无 Gateway' : '写入 Gateway 审计') : (controlled.group === 'A' ? '无 Gateway' : '写入 Gateway 审计') }}</b></div>
            </div>
            <button type="button" class="primary-button" :disabled="!configValidation.valid || isRunning" @click="goPreflight">
              执行预检 →
            </button>
            <small class="summary-note">预检不会调用模型，也不会执行 Gateway 工具。</small>
          </aside>
        </div>
      </template>

      <template v-else-if="step === 3">
        <ExperimentPreflight
          :report="preflight"
          :loading="preflightLoading"
          :error="preflightError"
          :can-run="canRun"
          @refresh="runPreflight"
          @continue="goRun"
        />
      </template>

      <template v-else-if="step === 4">
        <ExperimentRunner
          :mode="mode"
          :status="runStatus"
          :error="runError"
          :elapsed="elapsed"
          :can-run="canRun"
          :title="confirmation.title"
          :lines="confirmation.lines"
          @run="runNow"
          @back="backToPreflight"
          @history="historyOpen = true"
        />
        <button type="button" class="back-link back-bottom" @click="step = 2">← 返回配置</button>
      </template>

      <template v-else>
        <ExperimentRunResult
          :mode="mode"
          :deepseek-result="deepseekResult"
          :e5-result="e5Result"
          @new-run="newRun"
        />
      </template>
    </section>

    <footer class="lab-footnote">
      <span>实验性质：{{ mode === 'real-llm' ? '真实 LLM 行为观察' : '确定性授权边界验证' }}</span>
      <span>所有运行都必须由用户主动确认；超时不会自动重试。</span>
    </footer>

    <ExperimentRunHistory v-model:open="historyOpen" :mode="mode" />
  </div>
</template>

<style scoped>
.lab-page {
  display: grid;
  gap: 14px;
  color: var(--text-primary);
}
.lab-hero {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 24px;
  padding: 20px 22px;
  border: 1px solid var(--border);
  border-radius: 12px;
  background:
    radial-gradient(circle at 8% 0%, rgba(47, 111, 237, 0.14), transparent 38%),
    radial-gradient(circle at 92% 5%, rgba(201, 138, 18, 0.1), transparent 32%),
    #0c1624;
}
.hero-copy {
  min-width: 0;
}
.eyebrow {
  color: var(--brand);
  font-family: ui-monospace, Consolas, monospace;
  font-size: 10px;
  letter-spacing: 0.12em;
}
h1 {
  margin: 6px 0 5px;
  font-size: 26px;
  line-height: 1.2;
}
h1 span {
  margin-left: 8px;
  color: var(--text-secondary);
  font-size: 14px;
  font-weight: 400;
}
.hero-copy > p {
  margin: 0;
  max-width: 720px;
  color: var(--text-secondary);
  font-size: 12px;
  line-height: 1.7;
}
.hero-badges {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
  margin-top: 11px;
}
.micro-badge {
  padding: 3px 7px;
  border: 1px solid rgba(76, 141, 255, 0.25);
  border-radius: 4px;
  background: rgba(76, 141, 255, 0.06);
  color: #9bbcf0;
  font-size: 10px;
}
.hero-controls {
  display: grid;
  gap: 9px;
  justify-items: end;
}
.connection-line {
  display: flex;
  align-items: center;
  gap: 7px;
  color: var(--muted);
  font-size: 10px;
}
.conn-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--muted);
}
.conn-dot.online {
  background: var(--allow);
  box-shadow: 0 0 0 3px rgba(53, 192, 125, 0.1);
}
.sep {
  color: #3a4d69;
}
.history-entry {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 6px 9px;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: #0d1827;
  color: var(--text-secondary);
  font-size: 10px;
  cursor: pointer;
}
.history-entry span {
  color: var(--brand);
}
.lab-statusbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 9px 12px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: #0b1420;
}
.mode-banner {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}
.mode-bar-code {
  font-family: ui-monospace, Consolas, monospace;
  font-size: 10px;
  letter-spacing: 0.05em;
}
.mode-banner.real .mode-bar-code { color: #78adff; }
.mode-banner.controlled .mode-bar-code { color: #e9b55c; }
.mode-bar-note {
  color: var(--muted);
  font-size: 10px;
}
.status-pair {
  display: flex;
  align-items: center;
  gap: 7px;
}
.status-label {
  color: var(--muted);
  font-family: ui-monospace, Consolas, monospace;
  font-size: 9px;
}
.run-chip {
  padding: 3px 7px;
  border: 1px solid var(--border);
  border-radius: 4px;
  color: var(--muted);
  font-size: 10px;
}
.run-chip.submitting,
.run-chip.running { color: #8eb9ff; border-color: rgba(76, 141, 255, 0.4); }
.run-chip.completed { color: var(--allow); border-color: rgba(53, 192, 125, 0.4); }
.run-chip.failed { color: var(--deny); border-color: rgba(239, 99, 99, 0.4); }
.run-chip.outcome_unknown { color: var(--warn); border-color: rgba(224, 163, 58, 0.4); }
.run-id-top {
  max-width: 210px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: #8fa9ce;
  font-size: 10px;
}
.stage-track {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 5px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.stage-track li {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  padding: 9px 10px;
  border: 1px solid var(--border);
  border-radius: 7px;
  background: #0c1522;
  cursor: not-allowed;
  opacity: 0.52;
}
.stage-track li.reachable {
  cursor: pointer;
  opacity: 1;
}
.stage-track li.active {
  border-color: rgba(76, 141, 255, 0.55);
  background: rgba(76, 141, 255, 0.09);
}
.stage-track li.done {
  border-color: rgba(53, 192, 125, 0.25);
}
.stage-num {
  color: var(--muted);
  font-family: ui-monospace, Consolas, monospace;
  font-size: 10px;
}
.stage-copy {
  display: grid;
  gap: 1px;
  min-width: 0;
}
.stage-copy b {
  font-size: 11px;
  font-weight: 500;
  white-space: nowrap;
}
.stage-copy small {
  color: var(--muted);
  font-size: 8px;
  letter-spacing: 0.04em;
}
.stage-panel {
  min-height: 420px;
  padding: 18px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: #0b1421;
}
.stage-heading {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 15px;
}
.section-kicker {
  color: var(--brand);
  font-family: ui-monospace, Consolas, monospace;
  font-size: 10px;
  letter-spacing: 0.08em;
}
h2 {
  margin: 5px 0 4px;
  font-size: 20px;
}
.stage-heading p {
  margin: 0;
  color: var(--text-secondary);
  font-size: 12px;
}
.selection-status {
  display: grid;
  gap: 3px;
  justify-items: end;
  color: var(--muted);
  font-size: 10px;
}
.selection-status b {
  color: var(--text-primary);
  font-size: 11px;
  font-weight: 500;
}
.back-link {
  border: 0;
  background: transparent;
  color: var(--muted);
  font-size: 11px;
  cursor: pointer;
  padding: 0;
}
.back-bottom {
  margin-top: 12px;
}
.config-layout {
  display: grid;
  grid-template-columns: minmax(0, 1.6fr) minmax(260px, 0.9fr);
  gap: 14px;
  align-items: start;
}
.config-form {
  display: grid;
  gap: 13px;
}
.form-block {
  display: grid;
  gap: 6px;
}
.form-block > label {
  color: var(--text-secondary);
  font-size: 11px;
  font-weight: 500;
}
.form-block small {
  color: var(--muted);
  font-size: 10px;
  line-height: 1.55;
}
.readonly-field,
.select-like {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 10px;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: #0a1320;
  color: var(--text-secondary);
  font-size: 11px;
}
.readonly-tag {
  color: var(--muted);
  font-size: 9px;
  white-space: nowrap;
}
select,
input[type='number'] {
  width: 100%;
  padding: 8px 10px;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: #0d1827;
  color: var(--text-primary);
  font-size: 11px;
  outline: none;
}
select:focus,
input[type='number']:focus {
  border-color: rgba(76, 141, 255, 0.5);
}
.group-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 6px;
}
.group-option {
  display: grid;
  gap: 3px;
  padding: 8px 9px;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: #0d1827;
  color: var(--text-secondary);
  text-align: left;
  cursor: pointer;
}
.group-option b {
  font-size: 10px;
  font-weight: 500;
}
.group-option small {
  font-size: 9px;
  color: var(--muted);
  line-height: 1.4;
}
.group-option.active {
  border-color: rgba(76, 141, 255, 0.55);
  background: rgba(76, 141, 255, 0.09);
  color: #cfe0ff;
}
.group-option:disabled {
  cursor: not-allowed;
  opacity: 0.55;
}
.trial-control {
  display: flex;
  align-items: center;
  gap: 8px;
}
.trial-control input {
  width: 92px;
}
.trial-control span {
  color: var(--muted);
  font-size: 10px;
}
.frozen-config {
  border: 1px solid var(--border);
  border-radius: 6px;
  background: #0a1320;
}
.frozen-config summary {
  padding: 8px 10px;
  color: var(--muted);
  font-size: 10px;
  cursor: pointer;
}
.frozen-config div {
  padding: 0 10px 9px;
  border-top: 1px solid var(--border);
}
.frozen-config p {
  margin: 7px 0 0;
  color: var(--text-secondary);
  font-size: 10px;
  line-height: 1.55;
}
.validation-list {
  margin: 0;
  padding: 8px 10px 8px 26px;
  border: 1px solid rgba(239, 99, 99, 0.35);
  border-radius: 6px;
  background: rgba(239, 99, 99, 0.06);
  color: #ffb2b2;
  font-size: 11px;
  line-height: 1.7;
}
.config-summary {
  position: sticky;
  top: 12px;
  display: grid;
  gap: 11px;
  padding: 14px;
  border: 1px solid rgba(76, 141, 255, 0.28);
  border-radius: 9px;
  background: #0e1a2b;
}
.summary-kicker {
  color: var(--brand);
  font-family: ui-monospace, Consolas, monospace;
  font-size: 9px;
  letter-spacing: 0.08em;
}
.config-summary > p {
  margin: 0;
  color: #c6d6ec;
  font-size: 12px;
  line-height: 1.75;
}
.summary-facts {
  display: grid;
  gap: 1px;
  border: 1px solid var(--border);
  border-radius: 6px;
  overflow: hidden;
  background: var(--border);
}
.summary-facts > div {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  padding: 7px 9px;
  background: #0b1523;
}
.summary-facts span {
  color: var(--muted);
  font-size: 10px;
}
.summary-facts b {
  color: var(--text-secondary);
  font-size: 10px;
  font-weight: 500;
  text-align: right;
}
.primary-button {
  padding: 9px 12px;
  border: 1px solid rgba(76, 141, 255, 0.6);
  border-radius: 6px;
  background: #2f6fed;
  color: #fff;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
}
.primary-button:disabled {
  cursor: not-allowed;
  opacity: 0.45;
}
.summary-note {
  color: var(--muted);
  font-size: 9px;
  line-height: 1.5;
}
.lab-footnote {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  padding: 0 3px;
  color: var(--muted);
  font-size: 9px;
}
@media (max-width: 1180px) {
  .lab-hero {
    flex-direction: column;
  }
  .hero-controls {
    width: 100%;
    justify-items: start;
  }
  .config-layout {
    grid-template-columns: 1fr;
  }
  .config-summary {
    position: static;
  }
}
@media (max-width: 820px) {
  .lab-hero {
    padding: 16px;
  }
  h1 {
    font-size: 22px;
  }
  .stage-track {
    grid-template-columns: repeat(5, minmax(58px, 1fr));
    overflow-x: auto;
    padding-bottom: 2px;
  }
  .stage-track li {
    padding: 8px 7px;
  }
  .stage-copy small {
    display: none;
  }
  .stage-panel {
    padding: 13px;
  }
  .stage-heading,
  .lab-statusbar,
  .lab-footnote {
    flex-direction: column;
    align-items: flex-start;
  }
  .status-pair {
    flex-wrap: wrap;
  }
  .group-grid {
    grid-template-columns: 1fr;
  }
}
@media (max-width: 520px) {
  .mode-bar-note {
    display: none;
  }
  .run-id-top {
    max-width: 150px;
  }
}
</style>
