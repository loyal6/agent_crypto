<script setup lang="ts">
import { computed, onUnmounted, reactive, ref, watch } from 'vue'
import { ElCollapse, ElCollapseItem, ElMessage, ElTooltip } from 'element-plus'
import DataSourceTag from '@/components/common/DataSourceTag.vue'
import AuthorizationResult from '@/components/authorization/AuthorizationResult.vue'
import { useAuthStore } from '@/stores/auth'
import { useAuthorization } from '@/composables/useAuthorization'
import {
  TOOL_NAMES_ALL,
  toolDefinition,
  type GatewayInvokePayload,
  type TokenIssuePayload,
  type ToolConstraint
} from '@/api/authorization'
import {
  buildAuthorizationSummary,
  canonicalAction,
  defaultArgs,
  formatJson,
  gatewayWasAuthorized,
  maskToken,
  parseArgsObject,
  parseCsvList
} from '@/utils/authorization'
import { formatEpoch, shortHash } from '@/utils/format'

const authStore = useAuthStore()
const {
  issued,
  activeToken,
  activeClaims,
  claimsSource,
  issuing,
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
const lastInvokedSignature = ref('')

const commit = computed(() => authStore.system?.git_commit?.slice(0, 7) || 'unknown')
const argsParse = computed(() => parseArgsObject(gatewayForm.argsText))
const authorizationSummary = computed(() =>
  buildAuthorizationSummary(
    form.agentId,
    Number(form.ttlSeconds),
    drafts.value.map((draft) => ({
      tool: draft.tool,
      pathPrefix: draft.pathPrefix,
      toAllow: draft.toAllow,
      actionsAllow: draft.actionsAllow,
      maxUses: draft.maxUses
    }))
  )
)
const formReady = computed(() => validateIssue() === '')
const flowSteps = computed(() => {
  const configState = issued.value ? 'done' : 'active'
  const issueState = issued.value ? 'done' : activeToken.value ? 'done' : 'waiting'
  const verifyStepState =
    verifyState.value === 'VERIFIED'
      ? 'done'
      : ['INVALID', 'EXPIRED', 'ERROR'].includes(verifyState.value)
        ? 'error'
        : activeToken.value
          ? 'active'
          : 'waiting'
  const resultState =
    gatewayOutcome.value === 'IDLE'
      ? verifyState.value === 'VERIFIED'
        ? 'active'
        : 'waiting'
      : gatewayOutcome.value === 'ERROR'
        ? 'error'
        : 'done'
  return [
    {
      label: '配置权限',
      hint: formReady.value ? '参数已填写' : '待完善参数',
      state: configState
    },
    {
      label: '签发凭证',
      hint: issued.value ? 'Token 已签发' : activeToken.value ? 'Token 已载入' : '等待签发',
      state: issueState
    },
    {
      label: '验证调用',
      hint:
        verifyState.value === 'VERIFIED'
          ? '验签通过'
          : ['INVALID', 'EXPIRED', 'ERROR'].includes(verifyState.value)
            ? '验签未通过'
            : '等待验签',
      state: verifyStepState
    },
    {
      label: '查看结果',
      hint:
        gatewayOutcome.value === 'IDLE'
          ? '等待调用'
          : gatewayOutcome.value === 'ERROR'
            ? '请求异常'
            : '已返回结果',
      state: resultState
    }
  ]
})
const verifyTitle = computed(() => {
  if (verifyState.value === 'VERIFIED') return 'Token 签名验证通过'
  if (verifyState.value === 'INVALID') return 'Token 无效'
  if (verifyState.value === 'EXPIRED') return 'Token 已过期'
  if (verifyState.value === 'ERROR') return '验证请求失败'
  return '尚未验证 Token'
})
const verifySub = computed(() => {
  if (verifyState.value === 'VERIFIED') return '签名与声明校验通过；这不代表具体工具调用一定获准。'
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
    activeToken.value,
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
const constraintsRows = computed(() => {
  const claims = activeClaims.value
  if (!claims) return []
  const constraints = claims.constraints || {}
  return claims.tools.map((tool) => ({
    tool,
    pathPrefix: constraints[tool]?.path_prefix || '',
    toAllow: constraints[tool]?.to_allow || [],
    actionsAllow: constraints[tool]?.actions_allow || [],
    maxUses: claims.max_uses?.[tool]
  }))
})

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
  maskToken(pendingInvoke.value?.token || activeToken.value)
)
const gatewayAuthorized = computed(() => gatewayWasAuthorized(gatewayEnvelope.value))

function validateIssue(): string {
  const agent = form.agentId.trim()
  if (!agent) return 'Agent ID 必填'
  if (agent.length > 64) return 'Agent ID 不能超过 64 个字符'
  if (!form.tools.length) return '至少选择一个工具'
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

async function onIssue(): Promise<void> {
  formError.value = validateIssue()
  if (formError.value) return
  const ok = await issue(buildIssuePayload())
  if (ok) {
    showToken.value = false
    credentialOpen.value = []
    ElMessage.success('Token 已签发，仅保存在当前页面内存')
  }
}

async function onVerify(): Promise<void> {
  await verify()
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
    gatewayForm.argsText = formatJson({ path: '/secrets.txt' })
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

function openConfirm(): void {
  gatewayFormError.value = ''
  if (!activeToken.value) {
    gatewayFormError.value = '请先签发或验证 Token'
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
    token: activeToken.value,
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
  lastInvokedSignature.value = currentFormSignature.value
  const ok = await confirmInvoke()
  confirmVisible.value = false
  if (!ok && gatewayOutcome.value === 'ERROR') {
    ElMessage.warning('Gateway 请求异常，请查看结果区')
  }
}

function onConfirmClosed(): void {
  if (!invoking.value) cancelInvoke()
}

watch(activeClaims, (claims) => {
  if (!claims) return
  gatewayForm.session = claims.agent_id
  if (!claims.tools.includes(gatewayForm.tool)) {
    gatewayForm.tool = claims.tools[0] || 'read_file'
    applyToolDefaults(gatewayForm.tool)
  }
}, { immediate: true })

function clearPage(): void {
  showToken.value = false
  credentialOpen.value = []
  safetyOpen.value = []
  verifyDetailsOpen.value = []
  previewOpen.value = []
  lastInvokedSignature.value = ''
  clearToken()
  formError.value = ''
  gatewayFormError.value = ''
  ElMessage.info('已清除当前页面令牌与验证结果')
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
        <p class="subtitle">配置权限、签发凭证，验证 Gateway 是否允许一次 Mock Tool 调用。</p>
        <div class="scope-note">
          <span class="scope-badge">受控演示</span>
          <span>手动构造工具调用请求，验证 Gateway 授权与执行控制；非真实 LLM 自主调用。</span>
        </div>
      </div>
      <div class="head-meta">
        <span class="commit">commit {{ commit }}</span>
        <span class="meta-sep" />
        <span>Ed25519 · 本地 FastAPI</span>
        <el-button size="small" :disabled="!activeToken" @click="clearPage">清空页面令牌</el-button>
      </div>
    </header>

    <nav class="flow-strip" aria-label="授权流程">
      <div
        v-for="(step, index) in flowSteps"
        :key="step.label"
        class="flow-step"
        :class="`is-${step.state}`"
      >
        <span class="flow-index">{{ index + 1 }}</span>
        <div class="flow-copy">
          <strong>{{ step.label }}</strong>
          <span>{{ step.hint }}</span>
        </div>
        <span v-if="index < flowSteps.length - 1" class="flow-arrow" aria-hidden="true">→</span>
      </div>
    </nav>

    <section class="stage-card stage-config">
      <div class="stage-head">
        <div>
          <span class="stage-kicker">阶段一</span>
          <h2>配置授权</h2>
          <p>确定 Agent 能使用哪些工具和操作。</p>
        </div>
        <span class="api-ref">POST /api/auth/token/issue</span>
      </div>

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
              <el-form-item v-if="draft.tool !== 'send_email'" label="允许动作">
                <el-input v-model="draft.actionsAllow" :placeholder="canonicalAction(draft.tool)" />
              </el-form-item>
              <el-form-item>
                <template #label>
                  最大使用次数
                  <el-tooltip
                    content="同一 Token 同一工具只允许一次 nonce 授权；max_uses 不能当作同工具重复调用开关。"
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
          <el-collapse-item title="安全说明：nonce、max_uses 与资源范围" name="safety">
            <p>
              每个 Token 的每项工具在 Gateway 侧只允许一次 nonce 授权；同一 Token 重复调用同一工具会触发
              AUTH_REPLAY_DETECTED，因此 max_uses 不能理解为同工具可重复调用。
            </p>
            <p>
              path_prefix 只约束 read_file / delete_file 的路径；to_allow 只约束 send_email 的收件人；
              actions_allow 约束动作。签发与验证响应均不包含 nonce 或 iat。
            </p>
          </el-collapse-item>
        </el-collapse>

        <div class="summary-box">
          <span class="summary-kicker">授权摘要 · 随表单实时更新</span>
          <p>{{ authorizationSummary }}</p>
        </div>

        <el-alert v-if="formError" :title="formError" type="error" :closable="false" show-icon />

        <div class="stage-actions">
          <el-button type="primary" :loading="issuing" @click="onIssue">签发 Token</el-button>
          <span class="inline-note">Token 仅保存在当前页面内存，默认掩码显示。</span>
        </div>
      </el-form>

      <div v-if="activeClaims" class="issued-state">
        <div class="issued-title">
          <span class="issued-check">✓</span>
          <div>
            <strong>{{ issued ? 'Token 已签发' : 'Token 已载入' }}</strong>
            <span>{{
              issued ? '可以进入下一步：验证 Token 或直接构造一次 Gateway 调用。' : '当前令牌来自验证输入，凭证详情仍可折叠查看。'
            }}</span>
          </div>
        </div>
        <div class="issued-meta">
          <span class="mono">{{ maskToken(activeToken) }}</span>
          <span>{{ activeClaims.agent_id }} · {{ claimsSource }} · 到期 {{ formatEpoch(activeClaims.exp) }}</span>
        </div>
      </div>

      <el-collapse v-if="activeClaims" v-model="credentialOpen" class="fold-block credential-fold">
        <el-collapse-item title="凭证、权限声明与原始 JSON" name="credential">
          <div class="credential-actions">
            <el-button size="small" @click="showToken = !showToken">
              {{ showToken ? '隐藏完整 Token' : '显示完整 Token' }}
            </el-button>
            <el-button size="small" :disabled="!activeToken" @click="copy(activeToken, 'Token')">
              复制 Token
            </el-button>
            <el-button size="small" @click="copyJson(activeClaims.constraints, 'constraints')">
              复制 constraints
            </el-button>
          </div>
          <pre v-if="showToken" class="token-block">{{ activeToken }}</pre>
          <p v-else class="token-masked">{{ maskToken(activeToken) }} <em>默认掩码，点击上方按钮显示</em></p>

          <div class="claims-grid">
            <div><span>agent_id</span><strong>{{ activeClaims.agent_id }}</strong></div>
            <div><span>jti</span><strong class="mono">{{ shortHash(activeClaims.jti) }}</strong></div>
            <div><span>exp</span><strong>{{ formatEpoch(activeClaims.exp) }}</strong></div>
            <div><span>tools</span><strong>{{ activeClaims.tools.join(', ') }}</strong></div>
            <div v-if="issued"><span>scheme</span><strong>{{ issued.scheme }}</strong></div>
            <div><span>max_uses</span><strong>{{ formatJson(activeClaims.max_uses) }}</strong></div>
          </div>

          <div class="claim-list">
            <div v-for="row in constraintsRows" :key="row.tool" class="claim-row">
              <span class="tool-pill">{{ row.tool }}</span>
              <span v-if="row.pathPrefix">path_prefix: <code>{{ row.pathPrefix }}</code></span>
              <span v-if="row.toAllow.length">to_allow: <code>{{ row.toAllow.join(', ') }}</code></span>
              <span v-if="row.actionsAllow.length">actions_allow: <code>{{ row.actionsAllow.join(', ') }}</code></span>
              <span>max_uses: <code>{{ row.maxUses ?? '未设置' }}</code></span>
            </div>
          </div>

          <p class="fold-note">原始 constraints：</p>
          <pre class="json-block">{{ formatJson(activeClaims.constraints) }}</pre>
          <p class="fold-note">原始 claims JSON：</p>
          <pre class="json-block">{{ formatJson(activeClaims) }}</pre>
          <p class="fold-note">完整声明与原始字段仅用于答辩核查；issue / verify 均不返回 nonce 与 iat。</p>
        </el-collapse-item>
      </el-collapse>
    </section>

    <section class="stage-card stage-verify">
      <div class="stage-head">
        <div>
          <span class="stage-kicker">阶段二</span>
          <h2>验证与调用</h2>
          <p>Gateway 根据凭证检查本次工具请求。</p>
        </div>
        <span class="api-ref">POST /api/auth/token/verify · POST /api/gateway/invoke</span>
      </div>

      <div class="verify-strip" :class="`is-${verifyTone}`">
        <div class="verify-main">
          <span class="verify-icon">{{ verifyMark }}</span>
          <div>
            <strong>{{ verifyTitle }}</strong>
            <p>{{ verifySub }}</p>
          </div>
        </div>
        <div class="verify-actions">
          <el-button size="small" :disabled="!issued" @click="loadIssuedToken">使用当前签发 Token</el-button>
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

      <div class="verify-input-row">
        <el-input
          v-model="verifyInput"
          type="password"
          show-password
          clearable
          placeholder="粘贴 Token 进行验证"
          class="mono-input"
          @keyup.enter="onVerify"
        />
        <span class="inline-note">手动输入或载入当前 Token；不写入 URL 或浏览器存储，技术说明默认折叠。</span>
      </div>

      <el-collapse v-model="verifyDetailsOpen" class="fold-block">
        <el-collapse-item title="验证详情与技术边界" name="verify-details">
          <p v-if="verifyMessage">{{ verifyMessage }}</p>
          <p v-else>尚未取得验证结果。</p>
          <p>
            验签只证明 Token 由本地 Ed25519 私钥签发且未过期，不检查本次 tool、action、args 是否在授权内。
            具体调用是否获准，由 Gateway 判断；授权通过后才会执行 Mock Tool。
          </p>
          <p>Claim 来源：{{ claimsSource || '无' }}；nonce 不在 issue / verify 响应中。</p>
        </el-collapse-item>
      </el-collapse>

      <div v-if="activeToken" class="gateway-section">
        <div class="subsection-head">
          <div>
            <h3>Gateway 调用</h3>
            <p>验签通过不代表本次调用获准；Gateway 才会对实际请求做授权判断，通过后才执行 Mock Tool。</p>
          </div>
        </div>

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
                <span v-else class="field-note">真实 Mock Tool 参数，将原样交给 Gateway。</span>
                <el-button size="small" text @click="formatArgs">格式化</el-button>
              </div>
            </el-form-item>
          </div>
        </el-form>

        <div class="scenario-row">
          <span class="scenario-label">场景</span>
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

        <div class="stage-actions">
          <el-button type="primary" :disabled="!activeToken" @click="openConfirm">
            确认并调用 Gateway
          </el-button>
          <span class="inline-note">每次调用都需要你主动确认，不会自动连续执行。</span>
        </div>
      </div>

      <div v-else class="empty-gateway">
        先签发或验证 Token，才能构造 Gateway 调用。
      </div>
    </section>

    <section class="stage-card result-stage">
      <div class="stage-head">
        <div>
          <span class="stage-kicker">阶段三</span>
          <h2>执行结果</h2>
          <p>观察授权是否通过，以及工具是否实际执行。</p>
        </div>
        <span class="api-ref">POST /api/gateway/invoke</span>
      </div>

      <AuthorizationResult
        :ready="Boolean(activeToken)"
        :envelope="gatewayEnvelope"
        :outcome="gatewayOutcome"
        :authorized="gatewayAuthorized"
        :error="gatewayError"
        :stale="resultStale"
      />
    </section>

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
        <p class="confirm-lead">即将发起一次真实 Gateway 调用；只有你确认后才会发出请求。</p>
        <div class="confirm-grid">
          <div><span>Tool</span><strong>{{ pendingInvoke?.tool || '-' }}</strong></div>
          <div><span>Action</span><strong>{{ pendingInvoke?.action || '默认' }}</strong></div>
          <div><span>Session</span><strong>{{ pendingInvoke?.session || '-' }}</strong></div>
          <div><span>Token</span><strong class="mono">{{ pendingTokenMasked }}</strong></div>
        </div>
        <p class="confirm-args-label">Args</p>
        <pre class="json-block">{{ pendingArgsText }}</pre>
        <p class="confirm-warning">
          验签通过不代表本次调用一定获准；Gateway 将按 Token 的 tool、scope、actions、max_uses 与 nonce 判断。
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
  padding-bottom: 12px;
  color: var(--text-primary);
}
h1 {
  margin: 5px 0 6px;
  font-size: 25px;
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
  color: #6f9eee;
  font-size: 12px;
  letter-spacing: 0.12em;
  font-weight: 600;
}
.subtitle {
  margin: 0;
  max-width: 760px;
  color: var(--text-secondary);
  font-size: 14px;
  line-height: 1.7;
}
.scope-note {
  display: flex;
  align-items: baseline;
  gap: 9px;
  flex-wrap: wrap;
  margin-top: 10px;
  color: var(--muted);
  font-size: 12px;
  line-height: 1.6;
}
.scope-badge {
  flex: 0 0 auto;
  padding: 2px 7px;
  border: 1px solid rgba(103, 166, 255, 0.32);
  border-radius: 3px;
  color: #8cbcff;
  background: rgba(72, 126, 213, 0.08);
  font-size: 12px;
}
.head-meta {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 9px;
  flex-wrap: wrap;
  padding-top: 4px;
  color: var(--muted);
  font-size: 12px;
  white-space: nowrap;
}
.commit {
  color: var(--muted);
  font-size: 12px;
}
.meta-sep {
  width: 1px;
  height: 12px;
  background: var(--border);
}
.flow-strip {
  display: flex;
  align-items: stretch;
  gap: 6px;
  margin-bottom: 22px;
  padding: 5px;
  border: 1px solid var(--border);
  border-radius: 9px;
  background: rgba(8, 17, 29, 0.5);
}
.flow-step {
  position: relative;
  display: flex;
  align-items: center;
  gap: 9px;
  flex: 1 1 0;
  min-width: 0;
  padding: 9px 11px;
  border-radius: 6px;
  background: rgba(98, 145, 210, 0.035);
}
.flow-step.is-active {
  background: rgba(52, 120, 220, 0.11);
  box-shadow: inset 0 0 0 1px rgba(74, 144, 241, 0.18);
}
.flow-step.is-done .flow-index {
  color: #7ce0ad;
  border-color: rgba(59, 196, 129, 0.45);
  background: rgba(59, 196, 129, 0.1);
}
.flow-step.is-error .flow-index {
  color: #f08b8b;
  border-color: rgba(239, 99, 99, 0.45);
  background: rgba(239, 99, 99, 0.09);
}
.flow-index {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: 21px;
  height: 21px;
  border: 1px solid rgba(130, 165, 214, 0.38);
  border-radius: 50%;
  color: #9bb8df;
  font-size: 12px;
  font-weight: 600;
}
.flow-step.is-active .flow-index {
  color: #9ecbff;
  border-color: rgba(103, 166, 255, 0.7);
  background: rgba(72, 126, 213, 0.18);
}
.flow-copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.flow-copy strong {
  color: var(--text-secondary);
  font-size: 13px;
  font-weight: 600;
  white-space: nowrap;
}
.flow-step.is-active .flow-copy strong,
.flow-step.is-done .flow-copy strong {
  color: var(--text-primary);
}
.flow-copy span {
  color: var(--muted);
  font-size: 12px;
  line-height: 1.35;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.flow-arrow {
  position: absolute;
  right: -9px;
  z-index: 1;
  color: rgba(125, 165, 215, 0.52);
  font-size: 12px;
}
.stage-card {
  position: relative;
  min-width: 0;
  padding: 20px;
  border: 1px solid rgba(82, 119, 169, 0.34);
  border-radius: 10px;
  background: linear-gradient(180deg, rgba(19, 36, 58, 0.82), rgba(10, 20, 33, 0.9));
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.13);
}
.stage-card + .stage-card {
  margin-top: 18px;
}
.stage-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 16px;
  margin-bottom: 16px;
  padding-bottom: 12px;
  border-bottom: 1px solid rgba(82, 119, 169, 0.22);
}
.stage-head h2 {
  margin: 3px 0 5px;
  color: var(--text-primary);
  font-size: 18px;
  line-height: 1.3;
}
.stage-head p {
  margin: 0;
  color: var(--text-secondary);
  font-size: 13px;
  line-height: 1.65;
}
.stage-kicker {
  color: #77a9ea;
  font-size: 12px;
  letter-spacing: 0.12em;
  text-transform: uppercase;
}
.api-ref {
  flex: 0 0 auto;
  padding-top: 2px;
  color: rgba(124, 153, 190, 0.62);
  font-family: ui-monospace, 'Cascadia Code', Consolas, monospace;
  font-size: 12px;
  line-height: 1.5;
  text-align: right;
}
.auth-form {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.form-grid {
  display: grid;
  gap: 0 14px;
}
.form-grid-three {
  grid-template-columns: minmax(180px, 1fr) minmax(210px, 1.1fr) minmax(130px, 0.6fr);
}
.form-grid-two {
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
}
.tool-rules {
  margin: 2px 0 4px;
  border-top: 1px solid rgba(82, 119, 169, 0.16);
}
.tool-rule-row {
  display: flex;
  gap: 16px;
  align-items: flex-start;
  padding: 12px 0 2px;
  border-bottom: 1px dashed rgba(82, 119, 169, 0.2);
}
.tool-rule-title {
  flex: 0 0 132px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding-top: 5px;
}
.tool-rule-title strong {
  color: #a7c8f4;
  font-family: ui-monospace, 'Cascadia Code', Consolas, monospace;
  font-size: 13px;
  font-weight: 600;
}
.tool-rule-title span {
  color: var(--muted);
  font-size: 12px;
  line-height: 1.55;
}
.tool-rule-fields {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0 12px;
  flex: 1;
  min-width: 0;
}
.help-dot {
  display: inline-grid;
  place-items: center;
  width: 13px;
  height: 13px;
  margin-left: 3px;
  border: 1px solid rgba(126, 160, 207, 0.48);
  border-radius: 50%;
  color: var(--muted);
  font-size: 9px;
  cursor: help;
}
.summary-box {
  margin: 10px 0 8px;
  padding: 12px 14px;
  border: 1px solid rgba(58, 134, 230, 0.25);
  border-left: 3px solid rgba(80, 157, 255, 0.72);
  border-radius: 6px;
  background: rgba(41, 99, 180, 0.09);
}
.summary-kicker {
  display: block;
  margin-bottom: 5px;
  color: #82b4f7;
  font-size: 12px;
  letter-spacing: 0.05em;
}
.summary-box p {
  margin: 0;
  color: #dce9fb;
  font-size: 14px;
  line-height: 1.7;
}
.stage-actions {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  margin-top: 10px;
}
.inline-note {
  color: var(--muted);
  font-size: 12px;
  line-height: 1.55;
}
.issued-state {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
  margin-top: 14px;
  padding: 12px 14px;
  border: 1px solid rgba(58, 191, 122, 0.28);
  border-radius: 7px;
  background: rgba(37, 124, 84, 0.08);
}
.issued-title {
  display: flex;
  align-items: center;
  gap: 10px;
}
.issued-check {
  display: grid;
  place-items: center;
  width: 25px;
  height: 25px;
  flex: 0 0 auto;
  border: 1px solid rgba(91, 220, 150, 0.48);
  border-radius: 50%;
  color: #78e4a9;
  font-size: 14px;
}
.issued-title div {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.issued-title strong {
  color: #c9f4db;
  font-size: 13px;
  font-weight: 600;
}
.issued-title span {
  color: rgba(164, 208, 187, 0.82);
  font-size: 12px;
}
.issued-meta {
  display: flex;
  flex-direction: column;
  gap: 3px;
  color: var(--muted);
  font-size: 12px;
  text-align: right;
  overflow-wrap: anywhere;
}
.fold-block {
  margin-top: 10px;
}
.credential-fold {
  margin-top: 12px;
}
.credential-actions {
  display: flex;
  gap: 7px;
  flex-wrap: wrap;
  margin-bottom: 9px;
}
.token-block,
.token-masked {
  margin: 0 0 12px;
  padding: 10px;
  border: 1px solid rgba(82, 119, 169, 0.24);
  border-radius: 5px;
  background: rgba(5, 13, 23, 0.64);
  color: #a9c9ee;
  font-family: ui-monospace, 'Cascadia Code', Consolas, monospace;
  font-size: 12px;
  line-height: 1.6;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}
.token-masked {
  color: var(--muted);
}
.token-masked em {
  color: rgba(132, 161, 197, 0.72);
  font-style: normal;
}
.claims-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
  margin-bottom: 10px;
}
.claims-grid div {
  min-width: 0;
  padding: 8px 9px;
  border: 1px solid rgba(82, 119, 169, 0.2);
  border-radius: 5px;
  background: rgba(9, 20, 34, 0.55);
}
.claims-grid span {
  display: block;
  margin-bottom: 3px;
  color: var(--muted);
  font-size: 12px;
}
.claims-grid strong {
  display: block;
  color: var(--text-secondary);
  font-size: 12px;
  font-weight: 500;
  overflow-wrap: anywhere;
}
.claim-list {
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.claim-row {
  display: flex;
  align-items: baseline;
  gap: 10px;
  flex-wrap: wrap;
  padding: 5px 0;
  color: var(--text-secondary);
  font-size: 12px;
  line-height: 1.5;
}
.claim-row code {
  color: #a9c9ee;
}
.tool-pill {
  padding: 1px 6px;
  border: 1px solid rgba(82, 144, 230, 0.32);
  border-radius: 3px;
  color: #9ec8ff;
  font-family: ui-monospace, 'Cascadia Code', Consolas, monospace;
  font-size: 12px;
}
.fold-note {
  margin: 10px 0 5px;
  color: var(--muted);
  font-size: 12px;
  line-height: 1.55;
}
.fold-note:last-child {
  margin-top: 8px;
}
.json-block {
  margin: 0;
  padding: 10px;
  max-height: 260px;
  overflow: auto;
  border: 1px solid rgba(82, 119, 169, 0.22);
  border-radius: 5px;
  background: rgba(5, 13, 23, 0.7);
  color: #a8c7ee;
  font-family: ui-monospace, 'Cascadia Code', Consolas, monospace;
  font-size: 12px;
  line-height: 1.6;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.verify-strip {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
  padding: 13px 14px;
  border: 1px solid rgba(82, 119, 169, 0.3);
  border-radius: 8px;
  background: rgba(8, 18, 31, 0.55);
}
.verify-strip.is-verified {
  border-color: rgba(58, 191, 122, 0.32);
  background: rgba(35, 117, 79, 0.08);
}
.verify-strip.is-failed {
  border-color: rgba(239, 99, 99, 0.3);
  background: rgba(130, 47, 47, 0.08);
}
.verify-main {
  display: flex;
  align-items: center;
  gap: 11px;
  min-width: 0;
}
.verify-icon {
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  flex: 0 0 auto;
  border: 1px solid rgba(134, 168, 214, 0.35);
  border-radius: 50%;
  color: #93b6e1;
  font-size: 16px;
}
.verify-strip.is-verified .verify-icon {
  color: #78e4a9;
  border-color: rgba(91, 220, 150, 0.5);
  background: rgba(59, 196, 129, 0.08);
}
.verify-strip.is-failed .verify-icon {
  color: #f08b8b;
  border-color: rgba(239, 99, 99, 0.45);
  background: rgba(239, 99, 99, 0.08);
}
.verify-main strong {
  display: block;
  color: var(--text-primary);
  font-size: 15px;
  line-height: 1.4;
}
.verify-main p {
  margin: 2px 0 0;
  color: var(--text-secondary);
  font-size: 12px;
  line-height: 1.55;
  overflow-wrap: anywhere;
}
.verify-actions {
  display: flex;
  gap: 7px;
  flex-wrap: wrap;
}
.verify-input-row {
  display: flex;
  align-items: center;
  gap: 11px;
  flex-wrap: wrap;
  margin-top: 10px;
}
.verify-input-row :deep(.el-input) {
  flex: 1 1 380px;
}
.gateway-section {
  margin-top: 20px;
  padding-top: 18px;
  border-top: 1px solid rgba(82, 119, 169, 0.24);
}
.subsection-head {
  margin-bottom: 10px;
}
.subsection-head h3 {
  margin: 0 0 4px;
  color: var(--text-primary);
  font-size: 16px;
}
.subsection-head p {
  margin: 0;
  color: var(--text-secondary);
  font-size: 13px;
  line-height: 1.65;
}
.field-note {
  display: block;
  margin-top: 3px;
  color: var(--muted);
  font-size: 12px;
  line-height: 1.45;
}
.field-error {
  color: #f08b8b;
  font-size: 12px;
  line-height: 1.45;
}
.args-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  margin-top: 4px;
}
.scenario-row {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  margin: 8px 0;
}
.scenario-label {
  margin-right: 2px;
  color: var(--muted);
  font-size: 12px;
}
.call-summary {
  display: flex;
  align-items: baseline;
  gap: 7px;
  flex-wrap: wrap;
  margin: 6px 0 10px;
  padding: 8px 10px;
  border-radius: 5px;
  background: rgba(82, 119, 169, 0.08);
  color: var(--muted);
  font-size: 12px;
}
.call-summary strong {
  color: #a9c9ee;
  font-family: ui-monospace, 'Cascadia Code', Consolas, monospace;
  font-size: 12px;
  font-weight: 500;
}
.empty-gateway {
  margin-top: 16px;
  padding: 16px;
  border: 1px dashed rgba(82, 119, 169, 0.35);
  border-radius: 6px;
  color: var(--muted);
  font-size: 13px;
  text-align: center;
}
.result-stage {
  background: linear-gradient(180deg, rgba(22, 42, 66, 0.9), rgba(9, 19, 32, 0.94));
}
.result-stage :deep(.gateway-result) {
  background: rgba(6, 14, 24, 0.35);
}
.dialog-title {
  color: var(--text-primary);
  font-size: 16px;
  font-weight: 600;
}
.confirm-body {
  color: var(--text-secondary);
}
.confirm-lead {
  margin: 0 0 10px;
  font-size: 13px;
  line-height: 1.65;
}
.confirm-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 7px 14px;
  margin-bottom: 9px;
}
.confirm-grid div {
  min-width: 0;
}
.confirm-grid span {
  display: block;
  color: var(--muted);
  font-size: 12px;
}
.confirm-grid strong {
  display: block;
  color: var(--text-primary);
  font-size: 12px;
  font-weight: 500;
  overflow-wrap: anywhere;
}
.confirm-args-label {
  margin: 8px 0 5px;
  color: var(--muted);
  font-size: 12px;
}
.confirm-warning {
  margin: 10px 0 0;
  padding: 8px 10px;
  border-left: 2px solid rgba(224, 163, 58, 0.7);
  background: rgba(224, 163, 58, 0.07);
  color: #e7c27c;
  font-size: 12px;
  line-height: 1.6;
}
.mono {
  font-family: ui-monospace, 'Cascadia Code', Consolas, monospace;
}
code {
  font-family: ui-monospace, 'Cascadia Code', Consolas, monospace;
  font-size: 0.94em;
}
:deep(.el-form-item) {
  margin-bottom: 11px;
}
:deep(.el-form-item__label) {
  margin-bottom: 3px !important;
  color: var(--text-secondary);
  font-size: 12px;
  line-height: 1.4;
}
:deep(.el-input__wrapper),
:deep(.el-textarea__inner) {
  background: rgba(7, 16, 28, 0.75);
  box-shadow: 0 0 0 1px rgba(82, 119, 169, 0.35) inset;
}
:deep(.el-input__wrapper.is-focus),
:deep(.el-textarea__inner:focus) {
  box-shadow: 0 0 0 1px rgba(88, 157, 255, 0.72) inset;
}
:deep(.el-input__inner),
:deep(.el-textarea__inner) {
  color: var(--text-primary);
  font-size: 13px;
}
:deep(.el-textarea__inner) {
  line-height: 1.55;
}
.mono-input :deep(.el-input__inner),
.mono-input :deep(.el-textarea__inner) {
  font-family: ui-monospace, 'Cascadia Code', Consolas, monospace;
  font-size: 12px;
}
:deep(.el-select) {
  width: 100%;
}
:deep(.el-collapse) {
  border-top-color: rgba(82, 119, 169, 0.24);
  border-bottom-color: rgba(82, 119, 169, 0.24);
}
:deep(.el-collapse-item__header) {
  min-height: 34px;
  height: auto;
  padding: 5px 0;
  background: transparent;
  border-bottom-color: rgba(82, 119, 169, 0.24);
  color: var(--muted);
  font-size: 12px;
  line-height: 1.5;
}
:deep(.el-collapse-item__wrap) {
  background: transparent;
  border-bottom-color: rgba(82, 119, 169, 0.24);
}
:deep(.el-collapse-item__content) {
  padding-bottom: 10px;
  color: var(--text-secondary);
  font-size: 12px;
  line-height: 1.65;
}
:deep(.el-collapse-item__content p) {
  margin: 0 0 7px;
}
:deep(.el-alert) {
  margin: 8px 0;
}
:deep(.el-button + .el-button) {
  margin-left: 0;
}
@media (max-width: 1100px) {
  .form-grid-three {
    grid-template-columns: 1fr 1fr;
  }
  .form-grid-three > :last-child {
    grid-column: 1 / -1;
  }
  .claims-grid {
    grid-template-columns: 1fr 1fr;
  }
  .tool-rule-row {
    gap: 10px;
  }
  .tool-rule-title {
    flex-basis: 112px;
  }
}
@media (max-width: 860px) {
  .page-head {
    flex-direction: column;
    gap: 8px;
  }
  .head-meta {
    justify-content: flex-start;
    padding-top: 0;
  }
  .flow-strip {
    flex-wrap: wrap;
  }
  .flow-step {
    flex: 1 1 calc(50% - 6px);
  }
  .flow-step:nth-child(2) .flow-arrow {
    display: none;
  }
  .stage-head {
    flex-direction: column;
    gap: 5px;
  }
  .api-ref {
    padding-top: 0;
    text-align: left;
  }
  .tool-rule-row {
    flex-direction: column;
    gap: 2px;
    padding-top: 10px;
  }
  .tool-rule-title {
    flex-basis: auto;
    flex-direction: row;
    align-items: baseline;
    gap: 8px;
    padding-top: 0;
  }
  .tool-rule-title span {
    font-size: 12px;
  }
  .tool-rule-fields {
    width: 100%;
  }
  .verify-strip {
    align-items: flex-start;
  }
}
@media (max-width: 760px) {
  .stage-card {
    padding: 14px;
  }
  h1 {
    font-size: 21px;
  }
  .subtitle {
    font-size: 13px;
  }
  .scope-note {
    font-size: 12px;
  }
  .flow-step {
    padding: 8px;
  }
  .flow-copy strong {
    font-size: 12px;
  }
  .form-grid-three,
  .form-grid-two,
  .tool-rule-fields,
  .claims-grid,
  .confirm-grid {
    grid-template-columns: 1fr;
  }
  .form-grid-three > :last-child {
    grid-column: auto;
  }
  .stage-head h2 {
    font-size: 17px;
  }
  .summary-box p {
    font-size: 13px;
  }
  .issued-meta {
    text-align: left;
  }
  .verify-actions {
    width: 100%;
  }
  .verify-actions :deep(.el-button) {
    flex: 1;
  }
  .verify-input-row :deep(.el-input) {
    flex-basis: 100%;
  }
  .scenario-row {
    gap: 5px;
  }
}
</style>
