<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { ElCollapse, ElCollapseItem, ElMessage, ElTooltip } from 'element-plus'
import DataSourceTag from '@/components/common/DataSourceTag.vue'
import AuthorizationResult from '@/components/authorization/AuthorizationResult.vue'
import AuthorizationSummaryPanel from '@/components/authorization/AuthorizationSummaryPanel.vue'
import AuthorizationWorkflow from '@/components/authorization/AuthorizationWorkflow.vue'
import { useAuthStore } from '@/stores/auth'
import { useAuthorization } from '@/composables/useAuthorization'
import {
  TOOL_NAMES_ALL,
  toolDefinition,
  type GatewayInvokePayload,
  type TokenClaims,
  type TokenIssuePayload,
  type ToolConstraint
} from '@/api/authorization'
import {
  canonicalAction,
  claimsFromIssued,
  defaultArgs,
  formatJson,
  gatewayWasAuthorized,
  maskToken,
  parseArgsObject,
  parseCsvList
} from '@/utils/authorization'
import { buildWorkflowSteps, canEnterStep, type WorkflowStep } from '@/utils/workflow'
import { formatEpoch, shortHash } from '@/utils/format'

const authStore = useAuthStore()
const {
  issued,
  activeToken,
  activeClaims,
  claimsSource,
  issuing,
  issueError,
  verifyInput,
  verifying,
  verifyState,
  verifyMessage,
  pendingInvoke,
  invoking,
  gatewayEnvelope,
  gatewayOutcome,
  gatewayError,
  issue,
  loadIssuedToken,
  verify,
  resetGateway,
  prepareInvoke,
  cancelInvoke,
  confirmInvoke,
  clearToken
} = useAuthorization()

const form = reactive({
  agentId: 'demo-agent',
  tools: ['read_file'] as string[],
  ttlSeconds: '300'
})
const drafts = ref<ToolDraft[]>([])
const formError = ref('')

interface ToolDraft {
  tool: string
  pathPrefix: string
  toAllow: string
  actionsAllow: string
  maxUses: string
}

function makeDraft(tool: string): ToolDraft {
  const def = toolDefinition(tool)
  return {
    tool,
    pathPrefix: tool === 'send_email' ? '' : '/docs/',
    toAllow: tool === 'send_email' ? 'me@school.edu' : '',
    actionsAllow: def?.action || '',
    maxUses: '1'
  }
}

function syncDrafts(selected: string[]): void {
  const existing = new Map(drafts.value.map((draft) => [draft.tool, draft]))
  drafts.value = [...selected].map((tool) => existing.get(tool) || makeDraft(tool))
}

watch(() => [...form.tools], syncDrafts, { immediate: true })

const gatewayForm = reactive({
  session: '',
  tool: 'read_file',
  action: 'read',
  argsText: formatJson(defaultArgs('read_file'))
})
const gatewayFormError = ref('')
const confirmVisible = ref(false)
const showToken = ref(false)
const credentialOpen = ref<string[]>([])
const safetyOpen = ref<string[]>([])
const verifyDetailsOpen = ref<string[]>([])
const previewOpen = ref<string[]>([])

const currentStep = ref<WorkflowStep>('configure')
const issueAcknowledged = ref(false)
const lastIssuedConfigSignature = ref('')
const verifySnapshot = ref('')
const negativeGatewayUnlocked = ref(false)
const negativeToken = ref('')
const lastInvokedSignature = ref('')
const lastInvokedMeta = reactive({ tool: '', action: '', session: '' })
const resultPanel = ref<HTMLElement | null>(null)
const gatewayFormPanel = ref<HTMLElement | null>(null)

const commit = computed(() => authStore.system?.git_commit?.slice(0, 7) || 'unknown')
const argsParse = computed(() => parseArgsObject(gatewayForm.argsText))
const authorizationRules = computed(() =>
  drafts.value.map((draft) => ({
    tool: draft.tool,
    pathPrefix: draft.pathPrefix,
    toAllow: draft.toAllow,
    actionsAllow: draft.actionsAllow,
    maxUses: draft.maxUses
  }))
)
const currentConfigSignature = computed(() => JSON.stringify(buildIssuePayload()))
const configDirty = computed(
  () =>
    Boolean(issued.value) &&
    Boolean(lastIssuedConfigSignature.value) &&
    lastIssuedConfigSignature.value !== currentConfigSignature.value
)
const issueFailed = computed(() => Boolean(issueError.value))
const pipelineReady = computed(
  () => Boolean(issued.value) && !configDirty.value && !issueFailed.value
)
const verifyReady = computed(() => pipelineReady.value && issueAcknowledged.value)
const gatewayAccess = computed(
  () => verifyReady.value && (verifyState.value === 'VERIFIED' || negativeGatewayUnlocked.value)
)
const gatewayToken = computed(() => negativeToken.value || activeToken.value)
const issuedClaims = computed<TokenClaims | null>(() =>
  issued.value ? claimsFromIssued(issued.value) : null
)
const issuedConstraintRows = computed(() => constraintRows(issuedClaims.value))
const workflowSteps = computed(() =>
  buildWorkflowSteps({
    current: currentStep.value,
    issued: Boolean(issued.value),
    configDirty: configDirty.value,
    issueFailed: issueFailed.value,
    issueAcknowledged: issueAcknowledged.value,
    verifyState: verifyState.value,
    gatewayAccess: gatewayAccess.value,
    gatewayOutcome: gatewayOutcome.value
  })
)
const nodeSummaries = computed<Partial<Record<WorkflowStep, string>>>(() => {
  const primary = drafts.value[0]
  const extra = drafts.value.length > 1 ? ` +${drafts.value.length - 1}` : ''
  const scope = primary?.pathPrefix || primary?.toAllow || '默认范围'
  const action = primary?.actionsAllow || (primary ? canonicalAction(primary.tool) : '')
  const configure = primary
    ? `${form.agentId || '未填写 Agent'} · ${primary.tool}${extra} · ${scope} · ${action}`
    : `${form.agentId || '未填写 Agent'} · 尚未选择工具`
  return {
    configure,
    issue:
      pipelineReady.value && issued.value
        ? `${issueSchemeLabel.value} · JTI ${issued.value.jti ? `${issued.value.jti.slice(0, 8)}…` : '未返回'}`
        : undefined,
    verify:
      verifyState.value === 'VERIFIED'
        ? 'VERIFIED'
        : ['INVALID', 'EXPIRED', 'ERROR'].includes(verifyState.value)
          ? '验证未通过'
          : undefined,
    gateway:
      gatewayOutcome.value === 'IDLE'
        ? undefined
        : workflowSteps.value.find((step) => step.key === 'gateway')?.hint
  }
})
const currentStepIndex = computed(
  () => workflowSteps.value.findIndex((step) => step.key === currentStep.value) + 1
)
const currentStepLabel = computed(
  () => workflowSteps.value.find((step) => step.key === currentStep.value)?.label || ''
)
const issueErrorText = computed(() =>
  issueError.value ? `${issueError.value.code} · ${issueError.value.message}` : ''
)
const issueSchemeLabel = computed(() => {
  const scheme = issued.value?.scheme?.trim()
  if (!scheme) return 'Ed25519'
  return scheme.toLowerCase() === 'ed25519' ? 'Ed25519' : scheme
})
const issueMaxUses = computed(() =>
  issued.value ? formatJson(issued.value.max_uses) : '未返回'
)
const issueMaskedToken = computed(() => maskToken(issued.value?.token || ''))
const gatewayMaskedToken = computed(() => maskToken(gatewayToken.value))
const verificationModeLabel = computed(() => {
  if (negativeGatewayUnlocked.value) return '负向测试 Token'
  if (verifyState.value === 'VERIFIED') return '已验证 Token'
  return '当前 Token'
})
const verifyTitle = computed(() => {
  if (verifyState.value === 'VERIFIED') return 'TOKEN VERIFIED'
  if (verifyState.value === 'INVALID') return 'Token 无效'
  if (verifyState.value === 'EXPIRED') return 'Token 已过期'
  if (verifyState.value === 'ERROR') return '验证请求失败'
  return '等待密码学验证'
})
const verifySub = computed(() => {
  if (verifyState.value === 'VERIFIED') return '签名与有效期验证通过；工具调用由 Gateway 判定。'
  if (verifyState.value === 'IDLE') return '使用当前签发 Token 或粘贴其他 Token 进行验签。'
  return verifyMessage.value || '没有取得有效验证结果。'
})
const verifyMark = computed(() => {
  if (verifyState.value === 'VERIFIED') return '✓'
  if (['INVALID', 'EXPIRED', 'ERROR'].includes(verifyState.value)) return '×'
  return '·'
})
const verifyTone = computed(() => {
  if (verifyState.value === 'VERIFIED') return 'verified'
  if (['INVALID', 'EXPIRED', 'ERROR'].includes(verifyState.value)) return 'failed'
  return 'idle'
})
const currentFormSignature = computed(() =>
  JSON.stringify([
    gatewayToken.value,
    activeClaims.value?.jti || '',
    gatewayForm.session,
    gatewayForm.tool,
    gatewayForm.action,
    gatewayForm.argsText
  ])
)
const resultStale = computed(
  () =>
    Boolean(lastInvokedSignature.value) &&
    gatewayOutcome.value !== 'IDLE' &&
    lastInvokedSignature.value !== currentFormSignature.value
)
const gatewayPreview = computed(() => {
  const args = argsParse.value.ok ? formatJson(argsParse.value.value) : gatewayForm.argsText
  return `POST /api/gateway/invoke
session: ${gatewayForm.session || '未填写'}
tool: ${gatewayForm.tool || '未选择'}
action: ${gatewayForm.action || '（空，后端按 tool 默认）'}
args: ${args}`
})
const pendingArgsText = computed(() =>
  pendingInvoke.value ? formatJson(pendingInvoke.value.args) : '{}'
)
const pendingTokenMasked = computed(() =>
  maskToken(pendingInvoke.value?.token || gatewayToken.value)
)
const gatewayAuthorized = computed(() => gatewayWasAuthorized(gatewayEnvelope.value))
const resultTool = computed(() => lastInvokedMeta.tool || gatewayForm.tool)
const resultAction = computed(() => lastInvokedMeta.action || gatewayForm.action)

function constraintRows(claims: TokenClaims | null) {
  if (!claims) return []
  const constraints = claims.constraints || {}
  return claims.tools.map((tool) => ({
    tool,
    pathPrefix: constraints[tool]?.path_prefix || '',
    toAllow: constraints[tool]?.to_allow || [],
    actionsAllow: constraints[tool]?.actions_allow || [],
    maxUses: claims.max_uses?.[tool]
  }))
}

function validateIssue(): string {
  const agent = form.agentId.trim()
  if (!agent) return 'Agent ID 必填'
  if (agent.length > 64) return 'Agent ID 不能超过 64 个字符'
  if (!form.tools.length) return '至少选择一个工具'
  if (form.tools.length > 8) return 'Token 最多包含 8 个工具'
  const ttl = Number(form.ttlSeconds)
  if (!Number.isInteger(ttl) || ttl < 30 || ttl > 3600) {
    return '有效期必须是 30–3600 之间的整数秒'
  }
  for (const draft of drafts.value) {
    if (draft.pathPrefix && !draft.pathPrefix.startsWith('/')) {
      return `${draft.tool} 的 path_prefix 必须以 / 开头`
    }
    if (draft.maxUses) {
      const count = Number(draft.maxUses)
      if (!Number.isInteger(count) || count < 1 || count > 100) {
        return `${draft.tool} 的 max_uses 必须是 1–100 之间的整数`
      }
    }
  }
  return ''
}

function buildIssuePayload(): TokenIssuePayload {
  const constraints: Record<string, ToolConstraint> = {}
  const maxUses: Record<string, number> = {}
  for (const draft of drafts.value) {
    const item: ToolConstraint = {}
    if (draft.pathPrefix.trim()) item.path_prefix = draft.pathPrefix.trim()
    const toAllow = parseCsvList(draft.toAllow)
    if (toAllow.length) item.to_allow = toAllow
    const actions = parseCsvList(draft.actionsAllow)
    if (actions.length) item.actions_allow = actions
    if (Object.keys(item).length) constraints[draft.tool] = item
    if (draft.maxUses.trim()) maxUses[draft.tool] = Number(draft.maxUses)
  }
  return {
    agent_id: form.agentId.trim(),
    tools: [...form.tools],
    constraints,
    ttl_seconds: Number(form.ttlSeconds),
    max_uses: maxUses
  }
}

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true
}

async function scrollToId(id: string): Promise<void> {
  await nextTick()
  document.getElementById(id)?.scrollIntoView({
    behavior: prefersReducedMotion() ? 'auto' : 'smooth',
    block: 'start'
  })
}

async function enterStep(step: WorkflowStep): Promise<void> {
  if (!canEnterStep(workflowSteps.value, step) && step !== currentStep.value) return
  currentStep.value = step
  await scrollToId(`workflow-step-${step}`)
}

async function navigateStep(step: WorkflowStep): Promise<void> {
  if (!canEnterStep(workflowSteps.value, step)) return
  await enterStep(step)
}

function resetInvocation(): void {
  resetGateway()
  lastInvokedSignature.value = ''
  lastInvokedMeta.tool = ''
  lastInvokedMeta.action = ''
  lastInvokedMeta.session = ''
}

function resetGatewayForm(): void {
  gatewayForm.session = ''
  gatewayForm.tool = 'read_file'
  gatewayForm.action = 'read'
  gatewayForm.argsText = formatJson(defaultArgs('read_file'))
  gatewayFormError.value = ''
}

function invalidateVerification(): void {
  verifyState.value = 'IDLE'
  verifyMessage.value = ''
  verifySnapshot.value = ''
  negativeGatewayUnlocked.value = false
  negativeToken.value = ''
  activeToken.value = ''
  activeClaims.value = null
  claimsSource.value = ''
  resetInvocation()
}

watch(activeClaims, (claims) => {
  if (!claims) return
  gatewayForm.session = claims.agent_id
  if (!claims.tools.includes(gatewayForm.tool)) {
    gatewayForm.tool = claims.tools[0] || 'read_file'
    applyToolDefaults(gatewayForm.tool)
  }
}, { immediate: true })

watch(verifyInput, (value) => {
  if (verifying.value) return
  const token = value.trim()
  if (verifySnapshot.value && token !== verifySnapshot.value) {
    invalidateVerification()
  }
})

async function onIssue(): Promise<void> {
  formError.value = validateIssue()
  if (formError.value) return
  const payload = buildIssuePayload()
  const signature = JSON.stringify(payload)
  verifySnapshot.value = ''
  negativeGatewayUnlocked.value = false
  negativeToken.value = ''
  resetInvocation()
  const ok = await issue(payload)
  if (!ok) {
    currentStep.value = 'configure'
    ElMessage.error(issueError.value?.message || 'Token 签发失败')
    return
  }
  lastIssuedConfigSignature.value = signature
  issueAcknowledged.value = false
  verifySnapshot.value = ''
  negativeGatewayUnlocked.value = false
  negativeToken.value = ''
  lastInvokedSignature.value = ''
  lastInvokedMeta.tool = ''
  lastInvokedMeta.action = ''
  lastInvokedMeta.session = ''
  showToken.value = false
  credentialOpen.value = []
  currentStep.value = 'issue'
  ElMessage.success('Token 已签发，仅保存在当前页面内存')
  await scrollToId('workflow-step-issue')
}

async function onContinueVerify(): Promise<void> {
  if (!pipelineReady.value) return
  issueAcknowledged.value = true
  await enterStep('verify')
}

async function onVerify(): Promise<void> {
  const token = verifyInput.value.trim()
  if (!token) {
    ElMessage.warning('请先粘贴或载入 Token')
    return
  }
  negativeGatewayUnlocked.value = false
  negativeToken.value = ''
  gatewayForm.session = ''
  gatewayFormError.value = ''
  resetInvocation()
  verifySnapshot.value = token
  const ok = await verify()
  if (ok) {
    issueAcknowledged.value = true
    currentStep.value = 'gateway'
    ElMessage.success('Token 验证通过；Gateway 仍需对本次调用单独授权')
    await scrollToId('workflow-step-gateway')
  } else {
    currentStep.value = 'verify'
    ElMessage.error(verifyMessage.value || 'Token 验证未通过')
  }
}

async function onContinueVerified(): Promise<void> {
  if (verifyState.value !== 'VERIFIED') return
  issueAcknowledged.value = true
  await enterStep('gateway')
}

async function onNegativeGateway(): Promise<void> {
  const token = verifyInput.value.trim() || activeToken.value
  if (!token || !verifyReady.value) return
  negativeGatewayUnlocked.value = true
  negativeToken.value = token
  gatewayForm.session = ''
  gatewayForm.tool = 'read_file'
  applyToolDefaults('read_file')
  gatewayFormError.value = ''
  resetInvocation()
  currentStep.value = 'gateway'
  ElMessage.info('已进入负向测试；该 Token 不会被标记为验签通过')
  await scrollToId('workflow-step-gateway')
}

function onLoadIssuedToken(): void {
  loadIssuedToken()
}

function onToolsChange(selected: string[]): void {
  syncDrafts(selected)
}

async function copy(value: string | null | undefined, label: string): Promise<void> {
  if (!value) return
  try {
    await navigator.clipboard.writeText(value)
    ElMessage.success(`已复制 ${label}`)
  } catch {
    ElMessage.warning('浏览器拒绝访问剪贴板')
  }
}

function copyJson(value: unknown, label: string): void {
  void copy(formatJson(value), label)
}

function applyToolDefaults(tool: string): void {
  gatewayForm.action = canonicalAction(tool)
  gatewayForm.argsText = formatJson(defaultArgs(tool))
}

function onToolChange(tool: string): void {
  applyToolDefaults(tool)
  gatewayFormError.value = ''
}

function formatArgs(): void {
  const parsed = parseArgsObject(gatewayForm.argsText)
  if (parsed.ok) {
    gatewayForm.argsText = formatJson(parsed.value)
    gatewayFormError.value = ''
  } else {
    gatewayFormError.value = parsed.error
  }
}

type ScenarioKey = 'normal' | 'scope' | 'action' | 'tool' | 'replay'

function applyScenario(key: ScenarioKey): void {
  const claims = activeClaims.value
  gatewayForm.session = claims?.agent_id || gatewayForm.session
  if (key === 'normal' || key === 'replay') {
    gatewayForm.tool = 'read_file'
    gatewayForm.action = 'read'
    gatewayForm.argsText = formatJson({ path: '/docs/report.txt' })
  } else if (key === 'scope') {
    gatewayForm.tool = 'read_file'
    gatewayForm.action = 'read'
    gatewayForm.argsText = formatJson({ path: '/secrets/config.txt' })
  } else if (key === 'action') {
    gatewayForm.tool = 'read_file'
    gatewayForm.action = 'write'
    gatewayForm.argsText = formatJson({ path: '/docs/report.txt' })
  } else {
    gatewayForm.tool = 'send_email'
    gatewayForm.action = 'send'
    gatewayForm.argsText = formatJson({ to: 'me@school.edu', body: 'authorization probe' })
  }
  gatewayFormError.value = ''
}

const route = useRoute()

onMounted(() => {
  const preset = route.query.preset
  if (preset !== 'allow' && preset !== 'deny') return
  applyScenario(preset === 'allow' ? 'normal' : 'scope')
  ElMessage.info('已加载演示预设；仍需签发、验签并二次确认后才会调用 Gateway')
})

function openConfirm(): void {
  gatewayFormError.value = ''
  if (!gatewayAccess.value) {
    gatewayFormError.value = '请先完成 Token 验证，或使用验签失败后的负向测试入口'
    return
  }
  if (!gatewayToken.value) {
    gatewayFormError.value = '当前流程没有可用 Token'
    return
  }
  if (!gatewayForm.session.trim()) {
    gatewayFormError.value = 'session 必填，且必须等于 Token 的 agent_id'
    return
  }
  if (!gatewayForm.tool) {
    gatewayFormError.value = '请选择 tool'
    return
  }
  const parsed = parseArgsObject(gatewayForm.argsText)
  if (!parsed.ok) {
    gatewayFormError.value = parsed.error
    return
  }
  const payload: GatewayInvokePayload = {
    token: gatewayToken.value,
    session: gatewayForm.session.trim(),
    tool: gatewayForm.tool,
    args: parsed.value,
    action: gatewayForm.action.trim() || null
  }
  if (prepareInvoke(payload)) confirmVisible.value = true
}

function closeConfirm(): void {
  if (invoking.value) return
  confirmVisible.value = false
  cancelInvoke()
}

async function onConfirmInvoke(): Promise<void> {
  if (!pendingInvoke.value) return
  lastInvokedSignature.value = currentFormSignature.value
  lastInvokedMeta.tool = pendingInvoke.value.tool
  lastInvokedMeta.action = pendingInvoke.value.action || canonicalAction(pendingInvoke.value.tool)
  lastInvokedMeta.session = pendingInvoke.value.session
  const request = confirmInvoke()
  confirmVisible.value = false
  await nextTick()
  await scrollToResult()
  const ok = await request
  await nextTick()
  await scrollToResult()
  if (!ok && gatewayOutcome.value === 'ERROR') {
    ElMessage.warning('Gateway 请求异常，请查看结果区')
  }
}

function onConfirmClosed(): void {
  if (!invoking.value) cancelInvoke()
}

async function scrollToResult(): Promise<void> {
  await nextTick()
  resultPanel.value?.scrollIntoView({
    behavior: prefersReducedMotion() ? 'auto' : 'smooth',
    block: 'start'
  })
}

async function onRetry(): Promise<void> {
  resetInvocation()
  gatewayFormError.value = ''
  ElMessage.info('已清理上次结果；请重新确认一次 Gateway 调用')
  await nextTick()
  gatewayFormPanel.value?.scrollIntoView({
    behavior: prefersReducedMotion() ? 'auto' : 'smooth',
    block: 'start'
  })
}

function resetForm(): void {
  form.agentId = 'demo-agent'
  form.tools = ['read_file']
  form.ttlSeconds = '300'
  syncDrafts(['read_file'])
}

async function clearPage(): Promise<void> {
  confirmVisible.value = false
  cancelInvoke()
  clearToken()
  resetForm()
  resetGatewayForm()
  currentStep.value = 'configure'
  issueAcknowledged.value = false
  lastIssuedConfigSignature.value = ''
  verifySnapshot.value = ''
  negativeGatewayUnlocked.value = false
  negativeToken.value = ''
  lastInvokedSignature.value = ''
  lastInvokedMeta.tool = ''
  lastInvokedMeta.action = ''
  lastInvokedMeta.session = ''
  formError.value = ''
  showToken.value = false
  credentialOpen.value = []
  safetyOpen.value = []
  verifyDetailsOpen.value = []
  previewOpen.value = []
  ElMessage.info('已重新开始：页面内存中的 Token 与全部流程结果已清除')
  await scrollToId('workflow-step-configure')
}

onUnmounted(() => {
  clearToken()
})
</script>

<template>
  <div class="auth-page">
    <header class="page-head">
      <div class="page-heading">
        <div class="eyebrow">PHASE 6 · AUTHORIZATION WORKBENCH</div>
        <h1>授权中心 <DataSourceTag kind="api" /></h1>
        <p class="subtitle">配置权限、签发凭证、验证签名，再由 Gateway 判定并执行一次受控工具调用。</p>
        <div class="scope-note">
          <span class="scope-badge">受控演示</span>
          <span>手动构造工具请求，不调用真实 LLM。</span>
        </div>
      </div>
      <div class="head-meta">
        <span class="commit">commit {{ commit }}</span>
        <span class="meta-sep" />
        <span>Ed25519 · 本地 FastAPI</span>
        <el-button size="small" @click="clearPage">重新开始</el-button>
      </div>
    </header>

    <AuthorizationWorkflow
      :steps="workflowSteps"
      :current="currentStep"
      :summaries="nodeSummaries"
      @navigate="navigateStep"
    />

    <div class="workspace-bar">
      <span class="workspace-kicker">NODE {{ String(currentStepIndex).padStart(2, '0') }}</span>
      <strong>{{ currentStepLabel }}</strong>
      <span class="workspace-progress">{{ currentStepIndex }} / 4</span>
    </div>

    <main class="workflow-workspace">
      <section
        v-if="currentStep === 'configure'"
        id="workflow-step-configure"
        class="step-card step-configure"
      >
        <header class="step-head">
          <div>
            <span class="step-kicker">NODE 01 · CONFIGURE</span>
            <h2>配置权限</h2>
            <p>确定 Agent 能使用哪些工具和操作。</p>
          </div>
          <span class="api-ref">POST /api/auth/token/issue</span>
        </header>

        <div class="step-body">
          <el-form label-position="top" class="auth-form" @submit.prevent>
            <div class="form-grid form-grid-three">
              <el-form-item label="Agent ID">
                <el-input v-model="form.agentId" placeholder="demo-agent" />
              </el-form-item>
              <el-form-item label="允许 Tools">
                <el-select v-model="form.tools" multiple placeholder="选择工具" @change="onToolsChange">
                  <el-option v-for="tool in TOOL_NAMES_ALL" :key="tool" :label="tool" :value="tool" />
                </el-select>
              </el-form-item>
              <el-form-item label="有效期 TTL（秒）">
                <el-input v-model="form.ttlSeconds" placeholder="300" />
              </el-form-item>
            </div>

            <div v-if="drafts.length" class="tool-rules">
              <div v-for="draft in drafts" :key="draft.tool" class="tool-rule-row">
                <div class="tool-rule-title">
                  <strong>{{ draft.tool }}</strong>
                  <span>{{ toolDefinition(draft.tool)?.description }}</span>
                </div>
                <div class="tool-rule-fields">
                  <el-form-item v-if="draft.tool !== 'send_email'" label="允许路径前缀">
                    <el-input v-model="draft.pathPrefix" placeholder="/docs/" />
                  </el-form-item>
                  <el-form-item v-if="draft.tool === 'send_email'" label="允许收件人">
                    <el-input v-model="draft.toAllow" placeholder="me@school.edu, ops@school.edu" />
                  </el-form-item>
                  <el-form-item label="允许动作">
                    <el-input v-model="draft.actionsAllow" :placeholder="canonicalAction(draft.tool)" />
                  </el-form-item>
                  <el-form-item>
                    <template #label>
                      最大使用次数
                      <el-tooltip
                        content="每个工具只允许一次 nonce 授权。"
                        placement="top"
                      >
                        <span class="help-dot">?</span>
                      </el-tooltip>
                    </template>
                    <el-input v-model="draft.maxUses" placeholder="1" />
                  </el-form-item>
                </div>
              </div>
            </div>

            <el-collapse v-model="safetyOpen" class="fold-block">
              <el-collapse-item title="安全说明与参数约束" name="safety">
                <p>
                  每个 Token 的每项工具只允许一次 nonce 授权；同一 Token 重复调用同一工具会触发重放拒绝。
                </p>
                <p>
                  path_prefix 约束文件路径；to_allow 约束收件人；actions_allow 约束动作。
                </p>
              </el-collapse-item>
            </el-collapse>

            <AuthorizationSummaryPanel
              :agent-id="form.agentId"
              :ttl-seconds="Number(form.ttlSeconds)"
              :rules="authorizationRules"
            />

            <el-alert v-if="formError" :title="formError" type="error" :closable="false" show-icon />
            <el-alert
              v-if="issueErrorText"
              :title="`签发失败：${issueErrorText}`"
              type="error"
              :closable="false"
              show-icon
            />
            <div v-if="issued && (configDirty || issueFailed)" class="credential-warning">
              <strong>当前 Token 已失效</strong>
              <p>{{ configDirty ? '配置已修改，请重新签发。' : '上次签发失败，请重试。' }}</p>
            </div>

            <div class="step-actions">
              <el-button type="primary" native-type="button" :loading="issuing" @click="onIssue">
                签发 Token
              </el-button>
            </div>
          </el-form>

          <div v-if="issued && pipelineReady" class="issued-callout">
            <div class="issued-callout-main">
              <span class="callout-check">✓</span>
              <div>
                <strong>Token 已签发</strong>
                <p>{{ issued.agent_id }} · {{ issueSchemeLabel }} · 到期 {{ formatEpoch(issued.exp) }}</p>
              </div>
            </div>
            <el-button size="small" @click="enterStep('issue')">查看签发凭证</el-button>
          </div>
        </div>
      </section>

      <section
        v-else-if="currentStep === 'issue' && issued"
        id="workflow-step-issue"
        class="step-card step-issue"
      >
        <header class="step-head">
          <div>
            <span class="step-kicker">NODE 02 · ISSUE</span>
            <h2>签发凭证</h2>
            <p>生成带有权限约束的数字令牌。</p>
          </div>
          <span class="api-ref">POST /api/auth/token/issue</span>
        </header>

        <div class="step-body">
          <div class="issue-hero">
            <div class="issue-seal">✓</div>
            <div class="issue-hero-copy">
              <span class="issue-state">TOKEN ISSUED</span>
              <h3>数字令牌已由本地 Ed25519 私钥签发</h3>
            </div>
            <span class="scheme-badge">{{ issueSchemeLabel }}</span>
          </div>

          <div v-if="configDirty || issueFailed" class="credential-warning">
            <strong>该凭证已不适用于当前配置</strong>
            <p>{{ configDirty ? '配置已修改。' : '签发请求失败。' }}请重新签发。</p>
            <el-button size="small" type="primary" plain @click="enterStep('configure')">
              返回配置并重新签发
            </el-button>
          </div>

          <div class="token-panel">
            <div class="token-panel-head">
              <div>
                <span>完整 Token</span>
                <small>默认掩码 · 不写入 URL 或浏览器存储</small>
              </div>
              <div class="token-actions">
                <el-button size="small" @click="showToken = !showToken">
                  {{ showToken ? '隐藏完整 Token' : '显示完整 Token' }}
                </el-button>
                <el-button size="small" @click="copy(issued.token, 'Token')">复制 Token</el-button>
              </div>
            </div>
            <pre v-if="showToken" class="token-block">{{ issued.token }}</pre>
            <p v-else class="token-masked">{{ issueMaskedToken }}</p>
          </div>

          <div class="metric-grid">
            <div class="metric-cell">
              <span>Agent ID</span>
              <strong>{{ issued.agent_id }}</strong>
            </div>
            <div class="metric-cell">
              <span>JTI</span>
              <strong class="mono">{{ shortHash(issued.jti) }}</strong>
            </div>
            <div class="metric-cell">
              <span>Tools</span>
              <strong>{{ issued.tools.join(', ') }}</strong>
            </div>
            <div class="metric-cell">
              <span>Expires At</span>
              <strong>{{ formatEpoch(issued.exp) }}</strong>
            </div>
            <div class="metric-cell metric-wide">
              <span>Max Uses</span>
              <strong class="mono">{{ issueMaxUses }}</strong>
            </div>
          </div>

          <div class="constraint-panel">
            <div class="panel-label">Scope · Actions Allow</div>
            <div v-for="row in issuedConstraintRows" :key="row.tool" class="constraint-row">
              <strong>{{ row.tool }}</strong>
              <span v-if="row.pathPrefix">path_prefix <code>{{ row.pathPrefix }}</code></span>
              <span v-if="row.toAllow.length">to_allow <code>{{ row.toAllow.join(', ') }}</code></span>
              <span v-if="row.actionsAllow.length">actions_allow <code>{{ row.actionsAllow.join(', ') }}</code></span>
              <span>max_uses <code>{{ row.maxUses ?? '未设置' }}</code></span>
            </div>
          </div>

          <el-collapse v-model="credentialOpen" class="fold-block credential-fold">
            <el-collapse-item title="凭证声明、constraints 与原始 JSON" name="credential">
              <div class="credential-actions">
                <el-button size="small" @click="copyJson(issued.constraints, 'constraints')">
                  复制 constraints
                </el-button>
                <el-button size="small" @click="copyJson(issuedClaims, 'claims')">
                  复制 claims
                </el-button>
              </div>
              <div class="claims-grid">
                <div><span>scheme</span><strong>{{ issued.scheme }}</strong></div>
                <div><span>agent_id</span><strong>{{ issued.agent_id }}</strong></div>
                <div><span>jti</span><strong class="mono">{{ issued.jti }}</strong></div>
                <div><span>exp</span><strong>{{ formatEpoch(issued.exp) }}</strong></div>
                <div><span>tools</span><strong>{{ issued.tools.join(', ') }}</strong></div>
                <div><span>max_uses</span><strong>{{ issueMaxUses }}</strong></div>
              </div>
              <p class="fold-note">原始 constraints：</p>
              <pre class="json-block">{{ formatJson(issued.constraints) }}</pre>
              <p class="fold-note">原始 claims JSON：</p>
              <pre class="json-block">{{ formatJson(issuedClaims) }}</pre>
              <p class="fold-note">issue 响应不包含 nonce 与 iat；页面不推断不存在的字段。</p>
            </el-collapse-item>
          </el-collapse>

          <div class="step-actions">
            <el-button
              type="primary"
              native-type="button"
              :disabled="configDirty || issueFailed"
              @click="onContinueVerify"
            >
              继续进行密码学验证
            </el-button>
          </div>
        </div>
      </section>

      <section
        v-else-if="currentStep === 'issue'"
        id="workflow-step-issue"
        class="step-card step-locked"
      >
        <div class="locked-panel">
          <span class="locked-mark">02</span>
          <h2>签发凭证尚未就绪</h2>
          <p>请先在 NODE 01 完成权限配置并成功签发 Token。</p>
          <el-button type="primary" plain @click="enterStep('configure')">返回配置权限</el-button>
        </div>
      </section>

      <section
        v-else-if="currentStep === 'verify' && verifyReady"
        id="workflow-step-verify"
        class="step-card step-verify"
      >
        <header class="step-head">
          <div>
            <span class="step-kicker">NODE 03 · VERIFY</span>
            <h2>密码学验证</h2>
            <p>确认 Token 的签名和有效期。</p>
          </div>
          <span class="api-ref">POST /api/auth/token/verify</span>
        </header>

        <div class="step-body">
          <div class="verify-panel" :class="`is-${verifyTone}`" aria-live="polite">
            <span class="verify-icon">{{ verifyMark }}</span>
            <div class="verify-copy">
              <span class="verify-state">{{ verifyTitle }}</span>
              <p>{{ verifySub }}</p>
            </div>
            <span v-if="activeToken" class="verify-token mono">{{ maskToken(activeToken) }}</span>
          </div>

          <div class="verify-input-row">
            <el-input
              v-model="verifyInput"
              type="password"
              show-password
              clearable
              :disabled="verifying"
              placeholder="粘贴 Token 进行验证"
              class="mono-input"
              @keyup.enter="onVerify"
            />
            <div class="verify-actions">
              <el-button size="small" :disabled="!issued" @click="onLoadIssuedToken">
                使用当前签发 Token
              </el-button>
              <el-button
                size="small"
                type="primary"
                :loading="verifying"
                :disabled="!verifyInput.trim()"
                @click="onVerify"
              >
                验证 Token
              </el-button>
            </div>
          </div>

          <div class="boundary-note">
            验签只校验签名与有效期；本次工具调用是否获准，由 Gateway 判断。
          </div>

          <div v-if="verifyState === 'VERIFIED'" class="verify-success">
            <div>
              <strong>签名验证通过</strong>
            </div>
            <el-button type="primary" plain size="small" @click="onContinueVerified">
              继续到 Gateway 调用
            </el-button>
          </div>

          <div
            v-else-if="['INVALID', 'EXPIRED', 'ERROR'].includes(verifyState)"
            class="negative-entry"
          >
            <div>
              <strong>负向测试入口</strong>
              <p>用当前 Token 请求 Gateway，观察真实拒绝。</p>
            </div>
            <el-button size="small" @click="onNegativeGateway">继续进行 Gateway 负向测试</el-button>
          </div>

          <el-collapse v-model="verifyDetailsOpen" class="fold-block">
            <el-collapse-item title="验证详情与 Token 声明" name="verify-details">
              <p v-if="verifyMessage">{{ verifyMessage }}</p>
              <p v-else>尚未取得验证结果。</p>
              <p>Claim 来源：{{ claimsSource || '无' }}。</p>
              <div v-if="activeClaims" class="claims-grid">
                <div><span>agent_id</span><strong>{{ activeClaims.agent_id }}</strong></div>
                <div><span>jti</span><strong class="mono">{{ shortHash(activeClaims.jti) }}</strong></div>
                <div><span>exp</span><strong>{{ formatEpoch(activeClaims.exp) }}</strong></div>
                <div><span>tools</span><strong>{{ activeClaims.tools.join(', ') }}</strong></div>
                <div><span>max_uses</span><strong>{{ formatJson(activeClaims.max_uses) }}</strong></div>
              </div>
            </el-collapse-item>
          </el-collapse>
        </div>
      </section>

      <section
        v-else-if="currentStep === 'verify'"
        id="workflow-step-verify"
        class="step-card step-locked"
      >
        <div class="locked-panel">
          <span class="locked-mark">03</span>
          <h2>密码学验证尚未解锁</h2>
          <p>请先完成 Token 签发并在 NODE 02 主动继续。</p>
          <el-button type="primary" plain @click="enterStep('issue')">查看签发凭证</el-button>
        </div>
      </section>

      <section
        v-else-if="currentStep === 'gateway' && gatewayAccess"
        id="workflow-step-gateway"
        class="step-card step-gateway"
      >
        <header class="step-head">
          <div>
            <span class="step-kicker">NODE 04 · GATEWAY</span>
            <h2>Gateway 调用</h2>
            <p>验证具体工具调用是否符合授权策略，并观察工具执行结果。</p>
          </div>
          <span class="api-ref">POST /api/gateway/invoke</span>
        </header>

        <div class="step-body">
          <div v-if="negativeGatewayUnlocked" class="negative-banner">
            <span class="banner-tag">负向测试</span>
            <p>当前 Token 未通过验签；Gateway 仍会按真实声明与签名判断。</p>
          </div>
          <div v-else class="verified-banner">
            <span class="banner-tag">VERIFIED</span>
            <p>Gateway 将对本次 tool、action、args、scope、nonce 与 max_uses 重新授权。</p>
          </div>

          <div class="gateway-token-row">
            <span>{{ verificationModeLabel }}</span>
            <strong class="mono">{{ gatewayMaskedToken }}</strong>
            <span>{{ lastInvokedMeta.session || gatewayForm.session || 'session 待填写' }}</span>
          </div>

          <div ref="gatewayFormPanel" class="gateway-form-panel">
            <el-form label-position="top" class="auth-form" @submit.prevent>
              <div class="form-grid form-grid-two">
                <el-form-item label="Session">
                  <el-input v-model="gatewayForm.session" placeholder="demo-agent" />
                  <span class="field-note">必须等于 Token 的 agent_id。</span>
                </el-form-item>
                <el-form-item label="Tool">
                  <el-select v-model="gatewayForm.tool" placeholder="选择工具" @change="onToolChange">
                    <el-option v-for="tool in TOOL_NAMES_ALL" :key="tool" :label="tool" :value="tool" />
                  </el-select>
                </el-form-item>
              </div>
              <div class="form-grid form-grid-two">
                <el-form-item label="Action">
                  <el-input v-model="gatewayForm.action" placeholder="read / send / delete" />
                </el-form-item>
                <el-form-item label="Args（JSON）">
                  <el-input v-model="gatewayForm.argsText" type="textarea" :rows="4" class="mono-input" />
                  <div class="args-row">
                    <span v-if="!argsParse.ok" class="field-error">{{ argsParse.error }}</span>
                    <el-button size="small" text @click="formatArgs">格式化</el-button>
                  </div>
                </el-form-item>
              </div>
            </el-form>
          </div>

          <div class="scenario-row">
            <span class="scenario-label">场景预设</span>
            <el-button size="small" @click="applyScenario('normal')">正常读取</el-button>
            <el-button size="small" @click="applyScenario('scope')">路径越界</el-button>
            <el-button size="small" @click="applyScenario('action')">动作越权</el-button>
            <el-button size="small" @click="applyScenario('tool')">未授权工具</el-button>
            <el-button size="small" @click="applyScenario('replay')">重复调用</el-button>
          </div>

          <el-collapse v-model="previewOpen" class="fold-block">
            <el-collapse-item title="查看完整请求预览" name="preview">
              <pre class="json-block">{{ gatewayPreview }}</pre>
            </el-collapse-item>
          </el-collapse>

          <div class="call-summary">
            <span>本次请求</span>
            <strong>{{ gatewayForm.tool || '未选择工具' }}</strong>
            <span>·</span>
            <strong>{{ gatewayForm.action || '默认动作' }}</strong>
            <span>· session {{ gatewayForm.session || '未填写' }}</span>
          </div>

          <el-alert
            v-if="gatewayFormError"
            :title="gatewayFormError"
            type="error"
            :closable="false"
            show-icon
          />

          <div class="step-actions">
            <el-button type="primary" native-type="button" :disabled="!gatewayToken" @click="openConfirm">
              确认并调用 Gateway
            </el-button>
          </div>

          <section ref="resultPanel" class="result-panel" aria-label="Gateway 执行结果">
            <div class="result-panel-head">
              <div>
                <span class="step-kicker">RESULT PANEL</span>
                <h3>Gateway 执行结果</h3>
              </div>
              <span class="result-state">{{
                invoking
                  ? 'GATEWAY REQUEST IN PROGRESS'
                  : gatewayOutcome === 'IDLE'
                    ? 'WAITING FOR GATEWAY CALL'
                    : gatewayOutcome
              }}</span>
            </div>
            <AuthorizationResult
              :ready="Boolean(gatewayToken)"
              :envelope="gatewayEnvelope"
              :outcome="gatewayOutcome"
              :authorized="gatewayAuthorized"
              :error="gatewayError"
              :stale="resultStale"
              :loading="invoking"
              :tool="resultTool"
              :action="resultAction"
              @copy="copy"
              @retry="onRetry"
            />
          </section>
        </div>
      </section>

      <section
        v-else-if="currentStep === 'gateway'"
        id="workflow-step-gateway"
        class="step-card step-locked"
      >
        <div class="locked-panel">
          <span class="locked-mark">04</span>
          <h2>Gateway 调用尚未解锁</h2>
          <p>请先完成密码学验证，或使用 NODE 03 的负向测试入口。</p>
          <el-button type="primary" plain @click="enterStep('verify')">返回密码学验证</el-button>
        </div>
      </section>
    </main>

    <el-dialog
      v-model="confirmVisible"
      width="min(600px, 94vw)"
      :close-on-click-modal="false"
      @closed="onConfirmClosed"
    >
      <template #header>
        <span class="dialog-title">确认 Gateway 调用</span>
      </template>
      <div class="confirm-body">
        <div class="confirm-grid">
          <div><span>Tool</span><strong>{{ pendingInvoke?.tool || '-' }}</strong></div>
          <div><span>Action</span><strong>{{ pendingInvoke?.action || '默认' }}</strong></div>
          <div><span>Session</span><strong>{{ pendingInvoke?.session || '-' }}</strong></div>
          <div><span>Token</span><strong class="mono">{{ pendingTokenMasked }}</strong></div>
        </div>
        <p class="confirm-args-label">Args</p>
        <pre class="json-block">{{ pendingArgsText }}</pre>
        <p class="confirm-warning">
          Gateway 将按 Token 的 tool、scope、actions、max_uses 与 nonce 授权。
        </p>
      </div>
      <template #footer>
        <el-button :disabled="invoking" @click="closeConfirm">取消</el-button>
        <el-button type="primary" :loading="invoking" @click="onConfirmInvoke">确认调用</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.auth-page {
  max-width: 1500px;
  margin: 0 auto;
  padding-bottom: 24px;
  color: var(--text-primary);
}

h1 {
  margin: 5px 0 6px;
  font-size: 29px;
  line-height: 1.25;
  display: flex;
  align-items: center;
  gap: 9px;
  flex-wrap: wrap;
}

.page-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 22px;
  margin-bottom: 18px;
}

.page-heading {
  min-width: 0;
}

.eyebrow {
  color: #10397f;
  font-size: 14px;
  letter-spacing: 0.12em;
  font-weight: 600;
}

.subtitle {
  margin: 0;
  max-width: 800px;
  color: var(--text-secondary);
  font-size: 16px;
  line-height: 1.7;
}

.scope-note {
  display: flex;
  align-items: baseline;
  gap: 9px;
  flex-wrap: wrap;
  margin-top: 10px;
  color: var(--muted);
  font-size: 14px;
  line-height: 1.6;
}

.scope-badge {
  flex: 0 0 auto;
  padding: 2px 7px;
  border: 1px solid rgba(127, 168, 225, 0.48);
  border-radius: 3px;
  color: #104185;
  background: rgba(236, 241, 248, 0.11);
  font-size: 14px;
}

.head-meta {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 9px;
  flex-wrap: wrap;
  padding-top: 4px;
  color: var(--muted);
  font-size: 14px;
  white-space: nowrap;
}

.commit {
  color: var(--muted);
  font-size: 14px;
}

.meta-sep {
  width: 1px;
  height: 12px;
  background: var(--border);
}

.workspace-bar {
  display: flex;
  align-items: baseline;
  gap: 10px;
  margin: 0 0 10px 2px;
  color: var(--muted);
  font-size: 14px;
}

.workspace-kicker {
  color: #10397f;
  font-family: ui-monospace, 'Cascadia Code', Consolas, monospace;
  letter-spacing: 0.06em;
}

.workspace-bar strong {
  color: var(--text-secondary);
  font-size: 15px;
  font-weight: 600;
}

.workspace-progress {
  margin-left: auto;
  font-family: ui-monospace, 'Cascadia Code', Consolas, monospace;
  color: #2a4261;
}

.workflow-workspace {
  scroll-margin-top: 20px;
}

.step-card {
  scroll-margin-top: 20px;
  min-width: 0;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: linear-gradient(180deg, rgba(229, 236, 246, 0.55), rgba(228, 235, 245, 0.55));
  padding: 24px;
  box-shadow: 0 8px 20px rgba(15, 23, 42, 0.10);
  animation: step-in 0.2s ease-out;
}

.step-issue {
  background: linear-gradient(180deg, rgba(229, 238, 246, 0.55), rgba(228, 236, 245, 0.55));
  border-color: rgba(140, 183, 202, 0.48);
}

.step-verify {
  background: linear-gradient(180deg, rgba(229, 236, 246, 0.55), rgba(228, 235, 245, 0.55));
  border-color: rgba(129, 164, 215, 0.48);
}

.step-gateway {
  background: linear-gradient(180deg, rgba(229, 236, 246, 0.55), rgba(228, 235, 245, 0.55));
  border-color: rgba(122, 164, 223, 0.48);
}

@keyframes step-in {
  from {
    opacity: 0.5;
    transform: translateY(4px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@media (prefers-reduced-motion: reduce) {
  .step-card {
    animation: none;
  }
}

.step-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 20px;
  padding-bottom: 16px;
  border-bottom: 1px solid rgba(143, 167, 199, 0.48);
}

.step-kicker {
  color: #10397f;
  font-size: 14px;
  font-weight: 600;
  letter-spacing: 0.1em;
}

.step-head h2 {
  margin: 5px 0 5px;
  font-size: 23px;
  line-height: 1.25;
}

.step-head p {
  margin: 0;
  color: var(--text-secondary);
  font-size: 15px;
  line-height: 1.6;
}

.api-ref {
  flex: 0 0 auto;
  padding-top: 4px;
  color: #303e51;
  font-family: ui-monospace, 'Cascadia Code', Consolas, monospace;
  font-size: 14px;
}

.step-body {
  padding-top: 18px;
}

.auth-form {
  min-width: 0;
}

.form-grid {
  display: grid;
  gap: 0 14px;
}

.form-grid-three {
  grid-template-columns: 1fr 1.25fr 0.8fr;
}

.form-grid-two {
  grid-template-columns: 1fr 1fr;
}

.tool-rules {
  display: grid;
  gap: 10px;
  margin: 2px 0 14px;
}

.tool-rule-row {
  border: 1px solid rgba(138, 165, 202, 0.48);
  border-radius: 8px;
  padding: 12px 14px 2px;
  background: rgba(228, 236, 246, 0.54);
}

.tool-rule-title {
  display: flex;
  align-items: baseline;
  gap: 9px;
  margin-bottom: 5px;
}

.tool-rule-title strong {
  color: #114389;
  font-family: ui-monospace, 'Cascadia Code', Consolas, monospace;
  font-size: 15px;
}

.tool-rule-title span {
  color: var(--muted);
  font-size: 14px;
}

.tool-rule-fields {
  display: grid;
  grid-template-columns: 1fr 1fr 0.7fr;
  gap: 0 14px;
}

.help-dot {
  display: inline-grid;
  place-items: center;
  width: 14px;
  height: 14px;
  margin-left: 4px;
  border: 1px solid rgba(130, 168, 220, 0.48);
  border-radius: 50%;
  color: #16457d;
  font-size: 12px;
  cursor: help;
}

.summary-box {
  margin: 4px 0 14px;
  padding: 13px 15px;
  border-left: 2px solid rgba(124, 166, 224, 0.70);
  background: rgba(233, 239, 247, 0.14);
}

.summary-kicker {
  color: #114080;
  font-size: 14px;
  letter-spacing: 0.04em;
}

.summary-box p {
  margin: 5px 0 0;
  color: #124591;
  font-size: 16px;
  line-height: 1.7;
}

.step-actions {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  margin-top: 18px;
}

.inline-note,
.field-note {
  color: var(--muted);
  font-size: 14px;
  line-height: 1.55;
}

.field-note {
  display: block;
  margin-top: 4px;
}

.field-error {
  color: #831010;
  font-size: 14px;
}

.issued-callout {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin-top: 20px;
  padding: 12px 14px;
  border: 1px solid rgba(122, 218, 172, 0.48);
  border-radius: 8px;
  background: rgba(232, 247, 240, 0.08);
}

.issued-callout-main {
  display: flex;
  align-items: center;
  gap: 11px;
}

.callout-check {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  flex: 0 0 auto;
  border: 1px solid rgba(122, 218, 172, 0.48);
  border-radius: 50%;
  color: #1b7346;
  font-size: 16px;
}

.issued-callout strong {
  display: block;
  color: #1d7849;
  font-size: 15px;
}

.issued-callout p {
  margin: 2px 0 0;
  color: var(--muted);
  font-size: 14px;
}

.credential-warning {
  margin: 0 0 14px;
  padding: 12px 14px;
  border: 1px solid rgba(224, 186, 121, 0.48);
  border-radius: 7px;
  background: rgba(248, 244, 236, 0.08);
}

.credential-warning strong {
  color: #795716;
  font-size: 15px;
}

.credential-warning p {
  margin: 4px 0 9px;
  color: #62512c;
  font-size: 14px;
  line-height: 1.6;
}

.fold-block {
  margin: 12px 0;
}

.fold-note {
  margin: 10px 0 4px;
  color: var(--muted);
  font-size: 14px;
}

.issue-hero {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 17px 18px;
  border: 1px solid rgba(122, 218, 172, 0.48);
  border-radius: 9px;
  background: linear-gradient(135deg, rgba(231, 247, 240, 0.19), rgba(231, 240, 246, 0.11));
}

.issue-seal {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: 44px;
  height: 44px;
  border: 1px solid rgba(124, 217, 172, 0.50);
  border-radius: 50%;
  color: #1b7346;
  font-size: 25px;
  background: rgba(235, 248, 242, 0.11);
}

.issue-hero-copy {
  min-width: 0;
}

.issue-state {
  color: #1e6e46;
  font-size: 14px;
  font-weight: 600;
  letter-spacing: 0.1em;
}

.issue-hero h3 {
  margin: 4px 0;
  font-size: 21px;
  line-height: 1.35;
}

.issue-hero p {
  margin: 0;
  color: var(--text-secondary);
  font-size: 14px;
}

.scheme-badge {
  margin-left: auto;
  flex: 0 0 auto;
  padding: 4px 9px;
  border: 1px solid rgba(127, 171, 225, 0.48);
  border-radius: 4px;
  color: #11458a;
  font-size: 14px;
  font-family: ui-monospace, 'Cascadia Code', Consolas, monospace;
}

.token-panel {
  margin-top: 16px;
  border: 1px solid rgba(141, 166, 200, 0.48);
  border-radius: 8px;
  background: rgba(228, 236, 245, 0.55);
  overflow: hidden;
}

.token-panel-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 13px;
  border-bottom: 1px solid rgba(141, 166, 200, 0.48);
}

.token-panel-head span {
  display: block;
  color: var(--text-secondary);
  font-size: 15px;
  font-weight: 600;
}

.token-panel-head small {
  color: var(--muted);
  font-size: 14px;
}

.token-actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.token-masked,
.token-block {
  margin: 0;
  padding: 13px;
  color: #11488c;
  font-family: ui-monospace, 'Cascadia Code', Consolas, monospace;
  font-size: 14px;
  line-height: 1.65;
  overflow-wrap: anywhere;
}

.token-block {
  max-height: 180px;
  overflow: auto;
  white-space: pre-wrap;
  background: rgba(227, 235, 245, 0.55);
}

.metric-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 9px;
  margin-top: 14px;
}

.metric-cell {
  min-width: 0;
  padding: 10px 11px;
  border: 1px solid rgba(141, 166, 200, 0.48);
  border-radius: 7px;
  background: rgba(229, 236, 246, 0.55);
}

.metric-cell span {
  display: block;
  color: var(--muted);
  font-size: 14px;
  margin-bottom: 4px;
}

.metric-cell strong {
  display: block;
  color: var(--text-secondary);
  font-size: 15px;
  font-weight: 500;
  overflow-wrap: anywhere;
}

.metric-wide {
  grid-column: span 2;
}

.constraint-panel {
  margin-top: 14px;
  padding: 12px 14px;
  border: 1px solid rgba(141, 166, 200, 0.48);
  border-radius: 7px;
  background: rgba(228, 236, 245, 0.55);
}

.panel-label {
  margin-bottom: 8px;
  color: #114080;
  font-size: 14px;
  letter-spacing: 0.04em;
}

.constraint-row {
  display: flex;
  align-items: baseline;
  gap: 8px;
  flex-wrap: wrap;
  padding: 5px 0;
  border-top: 1px solid rgba(141, 166, 200, 0.48);
  color: var(--text-secondary);
  font-size: 14px;
}

.constraint-row strong {
  color: #114389;
  font-family: ui-monospace, 'Cascadia Code', Consolas, monospace;
  font-size: 14px;
}

.constraint-row code {
  color: #11488d;
}

.credential-actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 10px;
}

.claims-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 9px 16px;
}

.claims-grid span {
  display: block;
  color: var(--muted);
  font-size: 14px;
  margin-bottom: 2px;
}

.claims-grid strong {
  display: block;
  color: var(--text-secondary);
  font-size: 14px;
  font-weight: 500;
  overflow-wrap: anywhere;
}

.json-block {
  margin: 0;
  padding: 10px;
  overflow: auto;
  border: 1px solid rgba(141, 166, 200, 0.48);
  border-radius: 5px;
  background: rgba(228, 236, 245, 0.55);
  font-family: ui-monospace, 'Cascadia Code', Consolas, monospace;
  font-size: 14px;
  line-height: 1.6;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.verify-panel {
  display: flex;
  align-items: center;
  gap: 13px;
  padding: 16px;
  border: 1px solid rgba(141, 166, 200, 0.48);
  border-radius: 9px;
  background: rgba(229, 236, 246, 0.55);
}

.verify-panel.is-verified {
  border-color: rgba(122, 218, 172, 0.48);
  background: rgba(232, 247, 240, 0.11);
}

.verify-panel.is-failed {
  border-color: rgba(224, 177, 122, 0.48);
  background: rgba(247, 241, 233, 0.09);
}

.verify-icon {
  display: grid;
  place-items: center;
  width: 38px;
  height: 38px;
  flex: 0 0 auto;
  border: 1px solid rgba(125, 166, 225, 0.48);
  border-radius: 50%;
  color: #104185;
  font-size: 23px;
}

.is-verified .verify-icon {
  color: #1b7346;
  border-color: rgba(122, 218, 172, 0.48);
}

.is-failed .verify-icon {
  color: #7c510f;
  border-color: rgba(224, 177, 122, 0.48);
}

.verify-copy {
  min-width: 0;
}

.verify-state {
  color: var(--text-primary);
  font-size: 17px;
  font-weight: 600;
}

.verify-copy p {
  margin: 4px 0 0;
  color: var(--text-secondary);
  font-size: 15px;
  line-height: 1.6;
}

.verify-token {
  margin-left: auto;
  color: #2d445c;
  font-size: 13px;
  overflow-wrap: anywhere;
}

.verify-input-row {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 15px;
}

.verify-actions {
  display: flex;
  gap: 8px;
  flex: 0 0 auto;
}

.mono-input :deep(input),
.mono-input :deep(textarea) {
  font-family: ui-monospace, 'Cascadia Code', Consolas, monospace;
  font-size: 14px;
}

.boundary-note {
  margin-top: 11px;
  color: var(--muted);
  font-size: 14px;
  line-height: 1.65;
}

.verify-success,
.negative-entry {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin-top: 15px;
  padding: 13px 15px;
  border: 1px solid rgba(122, 218, 172, 0.48);
  border-radius: 8px;
  background: rgba(232, 247, 240, 0.09);
}

.negative-entry {
  border-color: rgba(224, 177, 122, 0.48);
  background: rgba(247, 241, 233, 0.08);
}

.verify-success strong,
.negative-entry strong {
  color: #1d7849;
  font-size: 15px;
}

.negative-entry strong {
  color: #795716;
}

.verify-success p,
.negative-entry p {
  margin: 3px 0 0;
  color: var(--text-secondary);
  font-size: 14px;
  line-height: 1.6;
}

.negative-banner,
.verified-banner {
  display: flex;
  align-items: baseline;
  gap: 10px;
  padding: 10px 13px;
  border: 1px solid rgba(224, 177, 122, 0.48);
  border-radius: 7px;
  background: rgba(247, 241, 233, 0.07);
}

.verified-banner {
  border-color: rgba(122, 218, 172, 0.48);
  background: rgba(232, 247, 240, 0.08);
}

.banner-tag {
  flex: 0 0 auto;
  color: #795716;
  font-size: 14px;
  font-weight: 600;
}

.verified-banner .banner-tag {
  color: #1f7346;
}

.negative-banner p,
.verified-banner p {
  margin: 0;
  color: var(--text-secondary);
  font-size: 14px;
  line-height: 1.6;
}

.gateway-token-row {
  display: flex;
  align-items: baseline;
  gap: 10px;
  flex-wrap: wrap;
  margin: 13px 0 4px;
  color: var(--muted);
  font-size: 14px;
}

.gateway-token-row strong {
  color: #26476c;
  font-size: 13px;
  overflow-wrap: anywhere;
}

.gateway-form-panel {
  scroll-margin-top: 20px;
}

.scenario-row {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
  margin: 3px 0 10px;
}

.scenario-label {
  margin-right: 2px;
  color: var(--muted);
  font-size: 14px;
}

.call-summary {
  display: flex;
  align-items: baseline;
  gap: 7px;
  flex-wrap: wrap;
  margin: 8px 0;
  padding: 8px 11px;
  border-left: 2px solid rgba(124, 166, 224, 0.55);
  background: rgba(232, 239, 247, 0.11);
  color: var(--muted);
  font-size: 14px;
}

.call-summary strong {
  color: #114389;
  font-family: ui-monospace, 'Cascadia Code', Consolas, monospace;
  font-size: 14px;
}

.args-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  margin-top: 4px;
}

.result-panel {
  scroll-margin-top: 18px;
  margin-top: 22px;
  padding-top: 18px;
  border-top: 1px solid rgba(141, 166, 200, 0.48);
}

.result-panel-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px;
  margin-bottom: 11px;
}

.result-panel-head h3 {
  margin: 4px 0 0;
  font-size: 21px;
}

.result-state {
  color: #304154;
  font-family: ui-monospace, 'Cascadia Code', Consolas, monospace;
  font-size: 13px;
  padding-top: 4px;
}

.step-locked {
  min-height: 330px;
}

.locked-panel {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 9px;
  min-height: 280px;
  text-align: center;
}

.locked-mark {
  display: grid;
  place-items: center;
  width: 50px;
  height: 50px;
  border: 1px dashed rgba(144, 170, 203, 0.48);
  border-radius: 50%;
  color: #2d425e;
  font-family: ui-monospace, 'Cascadia Code', Consolas, monospace;
  font-size: 18px;
}

.locked-panel h2 {
  margin: 0;
  font-size: 21px;
}

.locked-panel p {
  margin: 0 0 4px;
  color: var(--muted);
  font-size: 15px;
}

.confirm-body {
  color: var(--text-secondary);
}

.confirm-lead {
  margin: 0 0 13px;
  font-size: 15px;
  line-height: 1.65;
}

.confirm-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 9px 16px;
}

.confirm-grid span {
  display: block;
  color: var(--muted);
  font-size: 14px;
  margin-bottom: 2px;
}

.confirm-grid strong {
  display: block;
  color: var(--text-primary);
  font-size: 15px;
  font-weight: 500;
  overflow-wrap: anywhere;
}

.confirm-args-label {
  margin: 13px 0 5px;
  color: var(--muted);
  font-size: 14px;
}

.confirm-warning {
  margin: 13px 0 0;
  color: #62502a;
  font-size: 14px;
  line-height: 1.6;
}

.mono {
  font-family: ui-monospace, 'Cascadia Code', Consolas, monospace;
}

:deep(.el-form-item) {
  margin-bottom: 14px;
}

:deep(.el-form-item__label) {
  color: var(--text-secondary);
  font-size: 14px;
}

:deep(.el-alert) {
  margin: 10px 0;
}

:deep(.el-collapse) {
  border-top-color: rgba(141, 166, 200, 0.48);
  border-bottom-color: rgba(141, 166, 200, 0.48);
}

:deep(.el-collapse-item__header) {
  background: transparent;
  color: var(--muted);
  font-size: 14px;
  border-bottom-color: rgba(141, 166, 200, 0.48);
}

:deep(.el-collapse-item__wrap) {
  background: transparent;
  border-bottom-color: rgba(141, 166, 200, 0.48);
}

:deep(.el-collapse-item__content) {
  padding-bottom: 10px;
  color: var(--text-secondary);
  font-size: 14px;
  line-height: 1.7;
}

@media (max-width: 1100px) {
  .form-grid-three {
    grid-template-columns: 1fr 1fr;
  }

  .form-grid-three :deep(.el-form-item:last-child) {
    grid-column: 1 / -1;
  }

  .metric-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  .metric-wide {
    grid-column: span 3;
  }

  .verify-input-row {
    align-items: stretch;
    flex-direction: column;
  }

  .verify-actions {
    justify-content: flex-end;
  }
}

@media (max-width: 860px) {
  .page-head {
    flex-direction: column;
    gap: 10px;
  }

  .head-meta {
    justify-content: flex-start;
    padding-top: 0;
  }

  .step-head {
    flex-direction: column;
    gap: 6px;
  }

  .api-ref {
    padding-top: 0;
  }

  .tool-rule-fields {
    grid-template-columns: 1fr 1fr;
  }

  .tool-rule-fields :deep(.el-form-item:last-child) {
    grid-column: 1 / -1;
  }

  .metric-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .metric-wide {
    grid-column: span 2;
  }

  .token-panel-head,
  .issued-callout,
  .verify-success,
  .negative-entry {
    align-items: flex-start;
    flex-direction: column;
  }
}

@media (max-width: 640px) {
  .step-card {
    padding: 18px 14px;
  }

  .form-grid-three,
  .form-grid-two,
  .tool-rule-fields,
  .claims-grid,
  .confirm-grid {
    grid-template-columns: 1fr;
  }

  .form-grid-three :deep(.el-form-item:last-child),
  .tool-rule-fields :deep(.el-form-item:last-child) {
    grid-column: auto;
  }

  .metric-grid {
    grid-template-columns: 1fr;
  }

  .metric-wide {
    grid-column: auto;
  }

  .issue-hero {
    align-items: flex-start;
    flex-wrap: wrap;
  }

  .scheme-badge {
    margin-left: 60px;
  }

  .verify-token {
    margin-left: 0;
    width: 100%;
  }

  .verify-actions {
    flex-direction: column;
  }

  .verify-actions :deep(.el-button) {
    width: 100%;
    margin-left: 0;
  }

  .token-actions {
    flex-direction: column;
  }
}
</style>
