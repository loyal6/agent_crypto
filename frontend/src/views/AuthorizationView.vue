<script setup lang="ts">
import { computed, onUnmounted, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import DataSourceTag from '@/components/common/DataSourceTag.vue'
import StatusTag from '@/components/common/StatusTag.vue'
import { useAuthStore } from '@/stores/auth'
import { useAuthorization } from '@/composables/useAuthorization'
import {
  TOOL_DEFINITIONS,
  TOOL_NAMES_ALL,
  toolDefinition,
  type GatewayInvokePayload,
  type TokenIssuePayload,
  type ToolConstraint
} from '@/api/authorization'
import {
  canonicalAction,
  defaultArgs,
  formatJson,
  gatewayWasAuthorized,
  maskToken,
  outcomeLabel,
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

const commit = computed(() => authStore.system?.git_commit?.slice(0, 7) || 'unknown')
const argsParse = computed(() => parseArgsObject(gatewayForm.argsText))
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

const gatewayData = computed(() => gatewayEnvelope.value?.data || null)
const executionStatus = computed(() => gatewayData.value?.execution_status || '')
const gatewayAuthorized = computed(() => gatewayWasAuthorized(gatewayEnvelope.value))
const gatewayAuthLabel = computed(() => {
  if (gatewayOutcome.value === 'ERROR') return '请求异常'
  return gatewayAuthorized.value ? '通过' : '拒绝'
})
const gatewayCode = computed(() =>
  gatewayEnvelope.value?.error?.code || gatewayError.value?.code || ''
)
const gatewayMessage = computed(() =>
  gatewayEnvelope.value?.error?.message || gatewayError.value?.message || ''
)
const toolRequestId = computed(() => gatewayData.value?.request_id || '')
const httpRequestId = computed(() =>
  gatewayEnvelope.value?.request_id || gatewayEnvelope.value?.error?.request_id || ''
)
const resultText = computed(() => {
  if (!gatewayEnvelope.value) return ''
  if (gatewayData.value?.result === null || gatewayData.value?.result === undefined) return '未返回结果'
  return typeof gatewayData.value.result === 'string'
    ? gatewayData.value.result
    : formatJson(gatewayData.value.result)
})

const verifyLabels: Record<string, string> = {
  IDLE: '尚未验证',
  VERIFIED: 'VERIFIED · 验证通过',
  INVALID: 'INVALID · 无效',
  EXPIRED: 'EXPIRED · 已过期',
  ERROR: 'ERROR · 请求失败'
}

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
    ElMessage.success('Token 已签发，仅保存在当前页面内存')
  }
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
  gatewayEnvelope.value = null
  gatewayOutcome.value = 'IDLE'
  gatewayError.value = null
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
      <div>
        <div class="eyebrow">PHASE 6 · AUTHORIZATION</div>
        <h1>授权中心 <DataSourceTag kind="api" /></h1>
        <p>管理授权令牌，检查权限范围，验证工具调用是否符合授权策略。所有结果均来自本地 FastAPI。</p>
      </div>
      <div class="head-side">
        <span class="connection">
          <i class="dot" :class="{ ok: authStore.connected }" />
          {{ authStore.connected ? '后端已连接' : '未连接' }}
        </span>
        <span class="mono commit">{{ commit }}</span>
        <el-button size="small" :disabled="!activeToken" @click="clearPage">清空页面令牌</el-button>
      </div>
    </header>

    <section class="stack">
      <el-card shadow="never" class="panel">
        <template #header>
          <div class="card-head">
            <div class="title"><span class="step">01</span> 签发授权令牌</div>
            <div class="head-tags">
              <DataSourceTag kind="api" label="API 实时 · POST /api/auth/token/issue" />
              <span class="chip">仅内存</span>
            </div>
          </div>
        </template>

        <el-form label-position="top" class="issue-form" @submit.prevent="onIssue">
          <div class="form-grid three">
            <el-form-item label="Agent ID" required>
              <el-input v-model="form.agentId" maxlength="64" show-word-limit placeholder="demo-agent" />
            </el-form-item>
            <el-form-item label="工具（tools）" required>
              <el-select v-model="form.tools" multiple collapse-tags placeholder="选择工具">
                <el-option v-for="tool in TOOL_DEFINITIONS" :key="tool.name" :label="tool.name" :value="tool.name" />
              </el-select>
            </el-form-item>
            <el-form-item label="有效期 ttl_seconds" required>
              <el-input v-model="form.ttlSeconds" type="number" min="30" max="3600" />
            </el-form-item>
          </div>
          <p class="hint">
            后端只接受 <code>read_file</code>、<code>send_email</code>、<code>delete_file</code>；
            有效期范围 30–3600 秒。Agent ID 会作为后续 Gateway 的 session，必须保持一致。
          </p>

          <div class="tool-rows">
            <div v-for="draft in drafts" :key="draft.tool" class="tool-row">
              <div class="tool-row-head">
                <code>{{ draft.tool }}</code>
                <span>{{ toolDefinition(draft.tool)?.description }}</span>
              </div>
              <div class="tool-fields">
                <label v-if="draft.tool !== 'send_email'">
                  <span>path_prefix</span>
                  <el-input v-model="draft.pathPrefix" placeholder="/docs/" />
                </label>
                <label v-if="draft.tool === 'send_email'">
                  <span>to_allow（逗号分隔）</span>
                  <el-input v-model="draft.toAllow" placeholder="me@school.edu" />
                </label>
                <label>
                  <span>actions_allow（逗号分隔）</span>
                  <el-input v-model="draft.actionsAllow" :placeholder="canonicalAction(draft.tool)" />
                </label>
                <label>
                  <span>max_uses</span>
                  <el-input v-model="draft.maxUses" type="number" min="1" max="100" />
                </label>
              </div>
            </div>
          </div>

          <p class="hint warn-text">
            当前后端对同一 Token 的同一 tool 只允许一次 nonce 授权；<code>max_uses</code> 是声明上限，
            不承诺可以重复调用同一工具。重复调用会先得到 <code>AUTH_REPLAY_DETECTED</code>。
          </p>

          <el-alert v-if="formError" :title="formError" type="warning" :closable="false" show-icon />
          <el-alert
            v-if="issueError"
            :title="`${issueError.code} · ${issueError.message}`"
            type="error"
            :closable="false"
            show-icon
          />

          <div class="form-actions">
            <el-button type="primary" :loading="issuing" @click="onIssue">签发 Token</el-button>
            <span class="hint">Token 只保存在当前页面内存，不写入 localStorage、sessionStorage 或 URL。</span>
          </div>
        </el-form>

        <div v-if="issued" class="issued-box">
          <div class="result-head">
            <div>
              <span class="result-label">签发成功</span>
              <span class="mono result-id">{{ issued.jti }}</span>
            </div>
            <div class="head-tags">
              <el-button link type="primary" size="small" @click="showToken = !showToken">
                {{ showToken ? '隐藏完整 Token' : '显示完整 Token' }}
              </el-button>
              <el-button link type="primary" size="small" @click="copy(issued.token, 'Token')">复制 Token</el-button>
            </div>
          </div>
          <pre class="token-block">{{ showToken ? issued.token : maskToken(issued.token) }}</pre>
          <p class="hint">
            为避免截图或旁观泄漏，Token 默认隐藏；需要时可点击“显示完整 Token”，复制始终复制完整值。
            scheme: <code>{{ issued.scheme }}</code> · 过期时间: {{ formatEpoch(issued.exp) }}。
            页面的 Token 不会被持久化，刷新或离开页面即清除。
          </p>
        </div>
      </el-card>

      <div class="split-grid">
        <el-card shadow="never" class="panel">
          <template #header>
            <div class="card-head">
              <div class="title"><span class="step">02</span> 当前权限声明</div>
              <div class="head-tags">
                <span class="chip">{{ claimsSource === 'verified' ? 'verify 响应' : claimsSource === 'issued' ? '签发响应' : '空状态' }}</span>
              </div>
            </div>
          </template>

          <template v-if="activeClaims">
            <div class="claim-grid">
              <div class="claim-item">
                <span>Agent ID</span>
                <strong>{{ activeClaims.agent_id }}</strong>
              </div>
              <div class="claim-item">
                <span>JTI</span>
                <strong class="mono">{{ shortHash(activeClaims.jti, 10, 8) }}</strong>
              </div>
              <div class="claim-item">
                <span>Expires At</span>
                <strong>{{ formatEpoch(activeClaims.exp) }}</strong>
              </div>
              <div class="claim-item">
                <span>scheme</span>
                <strong>{{ claimsSource === 'issued' ? (issued?.scheme || '未提供') : '未提供' }}</strong>
              </div>
              <div class="claim-item">
                <span>Issued At</span>
                <strong>未提供</strong>
              </div>
              <div class="claim-item">
                <span>Nonce</span>
                <strong>未提供</strong>
              </div>
            </div>
            <p class="hint">
              issue / verify 响应不返回 <code>iat</code> 与 <code>nonce</code>，此处不推断；
              JTI 是后端返回的令牌标识。完整 JTI 可复制：
              <el-button link type="primary" size="small" @click="copy(activeClaims.jti, 'JTI')">复制 JTI</el-button>
            </p>

            <div class="claim-block">
              <div class="block-title">Tools</div>
              <div class="tag-row">
                <el-tag v-for="tool in activeClaims.tools" :key="tool" size="small" effect="plain">{{ tool }}</el-tag>
              </div>
            </div>

            <div class="claim-block">
              <div class="block-title">权限约束（按 tool 分组）</div>
              <div v-if="constraintsRows.length" class="constraint-list">
                <div v-for="row in constraintsRows" :key="row.tool" class="constraint-row">
                  <code class="constraint-tool">{{ row.tool }}</code>
                  <div class="constraint-values">
                    <span><em>path_prefix</em> {{ row.pathPrefix || '未设置' }}</span>
                    <span><em>to_allow</em> {{ row.toAllow.length ? row.toAllow.join(', ') : '未设置' }}</span>
                    <span><em>actions_allow</em> {{ row.actionsAllow.length ? row.actionsAllow.join(', ') : '未设置' }}</span>
                    <span><em>max_uses</em> {{ row.maxUses ?? '未提供' }}</span>
                  </div>
                </div>
              </div>
              <p v-else class="hint">后端返回了空 constraints，表示没有额外参数限制。</p>
            </div>

            <div class="claim-block">
              <div class="block-title">
                原始 constraints
                <el-button link type="primary" size="small" @click="copyJson(activeClaims.constraints, 'constraints')">复制 JSON</el-button>
              </div>
              <pre class="json-block">{{ formatJson(activeClaims.constraints) }}</pre>
            </div>
            <p class="hint">
              后端没有独立的顶层 <code>scope</code> 字段；资源范围体现在每个 tool 的
              <code>path_prefix</code> / <code>to_allow</code> 中。
            </p>
          </template>
          <el-empty v-else description="尚未签发或载入 Token，暂无权限声明" :image-size="72" />
        </el-card>

        <el-card shadow="never" class="panel">
          <template #header>
            <div class="card-head">
              <div class="title"><span class="step">03</span> Token 密码学验证</div>
              <DataSourceTag kind="api" label="API 实时 · POST /api/auth/token/verify" />
            </div>
          </template>

          <el-input
            v-model="verifyInput"
            type="password"
            show-password
            class="token-input"
            placeholder="粘贴已有 Token（eyJ...），或载入本次签发的 Token"
          />
          <div class="inline-actions">
            <el-button size="small" :disabled="!issued" @click="loadIssuedToken">载入本次签发</el-button>
            <el-button size="small" type="primary" :loading="verifying" @click="verify">验证 Token</el-button>
            <el-button size="small" :disabled="!verifyInput" @click="verifyInput = ''">清空输入</el-button>
          </div>

          <div v-if="verifyState !== 'IDLE'" class="verify-result" :class="`verify-${verifyState.toLowerCase()}`">
            <div class="verify-head">
              <span class="state-pill">{{ verifyLabels[verifyState] }}</span>
              <span v-if="verifyState === 'VERIFIED'" class="verify-ok">签名与声明校验通过</span>
            </div>
            <p>{{ verifyMessage }}</p>
          </div>

          <p class="hint">
            这里只调用签名与声明校验接口，不检查 nonce 是否已消费、max_uses 是否用尽，也不判断某个 tool/action 是否被授权。
            最终调用结果以 Gateway 的实际授权决策为准。
          </p>
          <div class="boundary-note">
            Token 验证与工具调用授权是两个不同阶段：验证通过 ≠ 有权调用某个 tool/action，也不代表后续执行一定成功。
          </div>
        </el-card>
      </div>

      <el-card shadow="never" class="panel">
        <template #header>
          <div class="card-head">
            <div class="title"><span class="step">04</span> Gateway 授权验证</div>
            <div class="head-tags">
              <DataSourceTag kind="api" label="API 实时 · POST /api/gateway/invoke" />
              <span class="chip danger">会真实执行</span>
            </div>
          </div>
        </template>

        <template v-if="activeToken">
          <div class="gateway-grid">
            <el-form label-position="top" class="gateway-form" @submit.prevent>
              <div class="form-grid two">
                <el-form-item label="Session（必须等于 Token agent_id）">
                  <el-input v-model="gatewayForm.session" maxlength="128" />
                </el-form-item>
                <el-form-item label="Tool">
                  <el-select v-model="gatewayForm.tool" @change="onToolChange">
                    <el-option v-for="tool in TOOL_NAMES_ALL" :key="tool" :label="tool" :value="tool">
                      <span>{{ tool }}</span>
                      <span v-if="activeClaims?.tools.includes(tool)" class="option-ok">Token 允许</span>
                    </el-option>
                  </el-select>
                </el-form-item>
                <el-form-item label="Action">
                  <el-input v-model="gatewayForm.action" maxlength="64" placeholder="read / send / delete" />
                </el-form-item>
              </div>
              <el-form-item label="Args（JSON 对象）">
                <el-input v-model="gatewayForm.argsText" type="textarea" :rows="6" class="json-input" />
              </el-form-item>
              <div class="inline-actions">
                <el-button size="small" @click="formatArgs">格式化 JSON</el-button>
                <el-button size="small" @click="applyToolDefaults(gatewayForm.tool)">载入工具默认参数</el-button>
                <span v-if="!argsParse.ok" class="parse-error">{{ argsParse.error }}</span>
                <span v-else class="parse-ok">JSON 可解析</span>
              </div>

              <div class="scenario-block">
                <div class="block-title">测试参数（只填充请求，不预判结果）</div>
                <div class="scenario-row">
                  <el-button size="small" @click="applyScenario('normal')">正常读取</el-button>
                  <el-button size="small" @click="applyScenario('scope')">越界路径</el-button>
                  <el-button size="small" @click="applyScenario('action')">未授权 action</el-button>
                  <el-button size="small" @click="applyScenario('tool')">不匹配 tool</el-button>
                  <el-button size="small" @click="applyScenario('replay')">重放检查</el-button>
                </div>
                <p class="hint">
                  场景只改变表单参数；是否通过由后端 Gateway 判断。正常调用会消费当前 Token 对
                  <code>read_file</code> 的 nonce，之后再调用同一 tool 会计为重放；要演示 scope/action 拒绝，请使用新签发的 Token。
                </p>
              </div>

              <div class="preview-block">
                <div class="block-title">调用预览</div>
                <pre class="json-block">{{ gatewayPreview }}</pre>
              </div>

              <el-alert v-if="gatewayFormError" :title="gatewayFormError" type="warning" :closable="false" show-icon />
              <div class="form-actions">
                <el-button type="warning" @click="openConfirm">调用 Gateway（需确认）</el-button>
                <span class="hint">点击后还会弹出二次确认；不会直接发送请求。</span>
              </div>
            </el-form>

            <div class="gateway-result">
              <div class="result-head">
                <div>
                  <span class="result-label">最近一次 Gateway 结果</span>
                  <span v-if="executionStatus" class="mono result-id">{{ executionStatus }}</span>
                </div>
                <span v-if="gatewayOutcome !== 'IDLE'" class="outcome-pill" :class="`outcome-${gatewayOutcome.toLowerCase()}`">
                  {{ outcomeLabel(gatewayOutcome) }}
                </span>
              </div>

              <div v-if="gatewayOutcome === 'IDLE' && !gatewayEnvelope" class="result-empty">
                尚未调用 Gateway。调用需要二次确认，且会真实执行本地 Mock Tool。
              </div>

              <template v-else>
                <div class="result-grid">
                  <div class="claim-item">
                    <span>Gateway 授权</span>
                    <strong :class="gatewayAuthorized ? 'text-allow' : 'text-deny'">
                      {{ gatewayAuthLabel }}
                    </strong>
                  </div>
                  <div class="claim-item">
                    <span>工具执行</span>
                    <strong>{{ executionStatus || gatewayError?.code || '未返回' }}</strong>
                  </div>
                  <div class="claim-item">
                    <span>executed</span>
                    <strong>{{ gatewayData ? String(gatewayData.executed) : '未返回' }}</strong>
                  </div>
                  <div class="claim-item">
                    <span>HTTP 请求 request_id</span>
                    <strong class="mono">{{ httpRequestId || '未返回' }}</strong>
                  </div>
                  <div class="claim-item wide">
                    <span>工具调用 request_id（data.request_id）</span>
                    <strong class="mono">{{ toolRequestId || '未返回' }}</strong>
                  </div>
                  <div v-if="gatewayCode" class="claim-item wide">
                    <span>错误码</span>
                    <strong class="mono">{{ gatewayCode }}</strong>
                  </div>
                  <div v-if="gatewayMessage" class="claim-item wide">
                    <span>拒绝 / 错误原因</span>
                    <strong>{{ gatewayMessage }}</strong>
                  </div>
                </div>

                <div v-if="executionStatus" class="claim-block">
                  <div class="block-title">execution_status</div>
                  <StatusTag :status="executionStatus" />
                </div>

                <div v-if="gatewayEnvelope" class="claim-block">
                  <div class="block-title">工具结果</div>
                  <pre class="json-block result-block">{{ resultText }}</pre>
                </div>

                <p class="hint">
                  授权通过只代表 Gateway 放行；工具是否成功执行要看 <code>execution_status</code> 与结果。
                  <code>data.request_id</code> 是工具调用/审计关联 id，与 HTTP envelope 的 request_id 不同。
                </p>
              </template>
            </div>
          </div>
        </template>
        <el-empty v-else description="请先签发或验证 Token，再进行 Gateway 授权验证" :image-size="72" />
      </el-card>
    </section>

    <el-dialog
      v-model="confirmVisible"
      title="确认真实调用 Gateway"
      width="min(680px, calc(100vw - 24px))"
      :close-on-click-modal="false"
      @closed="onConfirmClosed"
    >
      <div class="confirm-warning">
        这不是 dry-run。确认后会真实调用 <code>POST /api/gateway/invoke</code>，执行本地内存 Mock Tool，
        并写入审计事件。正常执行会消费该 Token 对同一 tool 的 nonce。
      </div>
      <div class="confirm-grid">
        <div><span>session</span><strong>{{ pendingInvoke?.session || '未提供' }}</strong></div>
        <div><span>tool</span><strong>{{ pendingInvoke?.tool || '未提供' }}</strong></div>
        <div><span>action</span><strong>{{ pendingInvoke?.action || '（空）' }}</strong></div>
        <div><span>Token</span><strong class="mono">{{ pendingTokenMasked }}</strong></div>
      </div>
      <div class="block-title">将提交的 args</div>
      <pre class="json-block">{{ pendingArgsText }}</pre>
      <p class="hint">完整 Token 不会写入 URL、控制台或持久化存储。</p>
      <template #footer>
        <el-button :disabled="invoking" @click="closeConfirm">取消</el-button>
        <el-button type="warning" :loading="invoking" @click="onConfirmInvoke">确认调用</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.auth-page {
  max-width: 1500px;
  margin: 0 auto;
  color: var(--text-primary);
}
.page-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 18px;
  margin-bottom: 16px;
}
.eyebrow {
  color: #6f9eee;
  font-size: 11px;
  letter-spacing: 0.12em;
  font-weight: 600;
}
h1 {
  margin: 5px 0 6px;
  font-size: 24px;
  line-height: 1.2;
  display: flex;
  align-items: center;
  gap: 9px;
  flex-wrap: wrap;
}
.page-head p {
  margin: 0;
  max-width: 760px;
  color: var(--text-secondary);
  font-size: 13px;
  line-height: 1.7;
}
.head-side {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  justify-content: flex-end;
  padding-top: 5px;
}
.connection {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--text-secondary);
  font-size: 12px;
  white-space: nowrap;
}
.dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--deny);
}
.dot.ok {
  background: var(--allow);
}
.commit {
  color: var(--muted);
  font-size: 11px;
}
.stack {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.panel {
  min-width: 0;
}
.card-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
  font-weight: 600;
}
.step {
  display: inline-grid;
  place-items: center;
  width: 24px;
  height: 20px;
  border: 1px solid rgba(76, 141, 255, 0.45);
  border-radius: 4px;
  color: #7db3ff;
  font-size: 10px;
  font-weight: 600;
}
.head-tags {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
}
.chip {
  display: inline-flex;
  align-items: center;
  height: 20px;
  padding: 0 7px;
  border: 1px solid var(--border);
  border-radius: 4px;
  color: var(--text-secondary);
  font-size: 11px;
}
.chip.danger {
  border-color: rgba(239, 99, 99, 0.45);
  color: #f18b8b;
  background: rgba(239, 99, 99, 0.08);
}
.issue-form {
  padding-top: 2px;
}
.form-grid {
  display: grid;
  gap: 0 14px;
}
.form-grid.three {
  grid-template-columns: 1.05fr 1.1fr 0.8fr;
}
.form-grid.two {
  grid-template-columns: 1fr 1fr;
}
:deep(.el-form-item__label) {
  color: var(--text-secondary);
  font-size: 12px;
  padding-bottom: 5px;
}
:deep(.el-form-item) {
  margin-bottom: 14px;
}
:deep(.el-input__wrapper),
:deep(.el-select__wrapper) {
  background: #0d1624;
  box-shadow: 0 0 0 1px var(--border) inset;
}
:deep(.el-input__inner),
:deep(.el-select__placeholder),
:deep(.el-select__selected-item) {
  font-size: 12px;
}
:deep(.el-textarea__inner) {
  background: #0d1624;
  box-shadow: 0 0 0 1px var(--border) inset;
  color: var(--text-primary);
  font-family: ui-monospace, 'Cascadia Code', Consolas, monospace;
  font-size: 12px;
  line-height: 1.6;
}
.hint {
  margin: 6px 0 10px;
  color: var(--muted);
  font-size: 12px;
  line-height: 1.65;
}
.hint code,
.page-head code {
  color: #9cc3ff;
}
.warn-text {
  border-left: 2px solid rgba(224, 163, 58, 0.65);
  padding-left: 9px;
}
.tool-rows {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 4px 0 8px;
}
.tool-row {
  border: 1px solid var(--border);
  border-radius: 7px;
  padding: 9px 10px;
  background: rgba(13, 22, 36, 0.55);
}
.tool-row-head {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin-bottom: 7px;
}
.tool-row-head code {
  color: #8fbcff;
  font-size: 12px;
}
.tool-row-head span {
  color: var(--muted);
  font-size: 11px;
}
.tool-fields {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}
.tool-fields label {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}
.tool-fields label > span {
  color: var(--text-secondary);
  font-size: 11px;
}
.form-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  margin-top: 4px;
}
.form-actions .hint {
  margin: 0;
}
.issued-box {
  margin-top: 14px;
  border-top: 1px solid var(--border);
  padding-top: 12px;
}
.result-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  margin-bottom: 8px;
}
.result-label {
  color: var(--text-secondary);
  font-size: 12px;
  margin-right: 8px;
}
.result-id {
  color: var(--muted);
  font-size: 11px;
  word-break: break-all;
}
.token-block,
.json-block {
  margin: 0;
  padding: 9px 10px;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: #0a1320;
  color: #a8c7f2;
  font-family: ui-monospace, 'Cascadia Code', Consolas, monospace;
  font-size: 11px;
  line-height: 1.6;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  word-break: break-all;
  max-height: 190px;
  overflow: auto;
}
.token-block {
  color: #9cc3ff;
}
.split-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.12fr) minmax(0, 0.88fr);
  gap: 12px;
  align-items: start;
}
.claim-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 1px;
  border: 1px solid var(--border);
  border-radius: 7px;
  overflow: hidden;
  background: var(--border);
}
.claim-item {
  min-width: 0;
  padding: 8px 10px;
  background: #0e1827;
}
.claim-item span {
  display: block;
  color: var(--muted);
  font-size: 11px;
  margin-bottom: 4px;
}
.claim-item strong {
  display: block;
  color: var(--text-primary);
  font-size: 12px;
  font-weight: 500;
  overflow-wrap: anywhere;
  word-break: break-word;
}
.claim-block {
  margin-top: 12px;
}
.block-title {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 6px;
  color: var(--text-secondary);
  font-size: 12px;
  font-weight: 500;
}
.tag-row {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.constraint-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.constraint-row {
  display: flex;
  gap: 10px;
  border: 1px solid var(--border);
  border-radius: 6px;
  padding: 7px 9px;
  background: rgba(13, 22, 36, 0.55);
}
.constraint-tool {
  color: #8fbcff;
  font-size: 11px;
  flex: 0 0 auto;
}
.constraint-values {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  color: var(--text-secondary);
  font-size: 11px;
  overflow-wrap: anywhere;
}
.constraint-values em {
  color: var(--muted);
  font-style: normal;
}
.token-input :deep(.el-input__wrapper) {
  min-height: 36px;
}
.inline-actions {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
  margin-top: 7px;
}
.verify-result {
  margin-top: 10px;
  border: 1px solid var(--border);
  border-radius: 7px;
  padding: 9px 10px;
  background: rgba(13, 22, 36, 0.5);
}
.verify-result p {
  margin: 5px 0 0;
  color: var(--text-secondary);
  font-size: 12px;
  line-height: 1.6;
  overflow-wrap: anywhere;
}
.verify-head {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.state-pill {
  display: inline-flex;
  align-items: center;
  min-height: 20px;
  padding: 0 7px;
  border-radius: 4px;
  font-size: 11px;
  border: 1px solid var(--border);
  color: var(--text-secondary);
}
.verify-verified {
  border-color: rgba(53, 192, 125, 0.4);
}
.verify-verified .state-pill {
  color: #6cdda1;
  border-color: rgba(53, 192, 125, 0.45);
  background: rgba(53, 192, 125, 0.1);
}
.verify-invalid,
.verify-expired,
.verify-error {
  border-color: rgba(239, 99, 99, 0.35);
}
.verify-invalid .state-pill,
.verify-expired .state-pill,
.verify-error .state-pill {
  color: #f18b8b;
  border-color: rgba(239, 99, 99, 0.45);
  background: rgba(239, 99, 99, 0.08);
}
.verify-ok {
  color: #6cdda1;
  font-size: 11px;
}
.boundary-note {
  border-left: 2px solid rgba(76, 141, 255, 0.65);
  padding: 7px 9px;
  color: #9cb8dd;
  background: rgba(76, 141, 255, 0.06);
  font-size: 12px;
  line-height: 1.65;
}
.gateway-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.06fr) minmax(0, 0.94fr);
  gap: 16px;
  align-items: start;
}
.gateway-form {
  min-width: 0;
}
.option-ok {
  float: right;
  color: #6cdda1;
  font-size: 10px;
}
.json-input :deep(.el-textarea__inner) {
  min-height: 118px !important;
}
.parse-ok {
  color: #6cdda1;
  font-size: 11px;
}
.parse-error {
  color: #f18b8b;
  font-size: 11px;
}
.scenario-block {
  margin-top: 11px;
}
.scenario-row {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.preview-block {
  margin-top: 11px;
}
.gateway-result {
  min-width: 0;
  border-left: 1px solid var(--border);
  padding-left: 16px;
}
.result-empty {
  min-height: 180px;
  display: grid;
  place-items: center;
  text-align: center;
  color: var(--muted);
  font-size: 12px;
  line-height: 1.7;
  border: 1px dashed var(--border);
  border-radius: 7px;
  padding: 20px;
}
.result-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 1px;
  border: 1px solid var(--border);
  border-radius: 7px;
  overflow: hidden;
  background: var(--border);
}
.result-grid .claim-item.wide {
  grid-column: 1 / -1;
}
.text-allow {
  color: #6cdda1 !important;
}
.text-deny {
  color: #f18b8b !important;
}
.outcome-pill {
  display: inline-flex;
  align-items: center;
  min-height: 22px;
  padding: 0 8px;
  border: 1px solid var(--border);
  border-radius: 4px;
  font-size: 11px;
  color: var(--text-secondary);
  white-space: nowrap;
}
.outcome-executed {
  color: #6cdda1;
  border-color: rgba(53, 192, 125, 0.45);
  background: rgba(53, 192, 125, 0.08);
}
.outcome-failed,
.outcome-unknown,
.outcome-denied {
  color: #f18b8b;
  border-color: rgba(239, 99, 99, 0.4);
  background: rgba(239, 99, 99, 0.07);
}
.outcome-error {
  color: #f0b45a;
  border-color: rgba(224, 163, 58, 0.45);
  background: rgba(224, 163, 58, 0.08);
}
.result-block {
  max-height: 220px;
  color: #c5d6ee;
}
.confirm-warning {
  border: 1px solid rgba(224, 163, 58, 0.42);
  border-radius: 6px;
  padding: 9px 10px;
  color: #e7c27c;
  background: rgba(224, 163, 58, 0.08);
  font-size: 12px;
  line-height: 1.65;
}
.confirm-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px 14px;
  margin-top: 12px;
}
.confirm-grid > div {
  min-width: 0;
}
.confirm-grid span {
  display: block;
  color: var(--muted);
  font-size: 11px;
  margin-bottom: 2px;
}
.confirm-grid strong {
  display: block;
  color: var(--text-primary);
  font-size: 12px;
  font-weight: 500;
  overflow-wrap: anywhere;
}
@media (max-width: 1199px) {
  .split-grid,
  .gateway-grid {
    grid-template-columns: 1fr;
  }
  .gateway-result {
    border-left: none;
    border-top: 1px solid var(--border);
    padding-left: 0;
    padding-top: 14px;
  }
}
@media (max-width: 760px) {
  .page-head {
    flex-direction: column;
  }
  .head-side {
    justify-content: flex-start;
    padding-top: 0;
  }
  .form-grid.three,
  .form-grid.two,
  .tool-fields {
    grid-template-columns: 1fr;
  }
  .claim-grid,
  .result-grid,
  .confirm-grid {
    grid-template-columns: 1fr;
  }
  .token-block,
  .json-block {
    font-size: 10px;
  }
}
</style>
