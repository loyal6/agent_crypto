<script setup lang="ts">
import { computed } from 'vue'
import { ElCollapse, ElCollapseItem } from 'element-plus'
import StatusTag from '@/components/common/StatusTag.vue'
import type { GatewayEnvelope } from '@/api/authorization'
import { formatJson, type GatewayOutcome } from '@/utils/authorization'

const props = defineProps<{
  ready: boolean
  envelope: GatewayEnvelope | null
  outcome: GatewayOutcome
  authorized: boolean
  error: { code: string; message: string } | null
  stale: boolean
  loading?: boolean
  tool?: string
  action?: string
}>()

const emit = defineEmits<{
  copy: [value: string, label: string]
  retry: []
}>()

const data = computed(() => props.envelope?.data || null)
const executionStatus = computed(() => data.value?.execution_status || '')
const code = computed(() => props.envelope?.error?.code || props.error?.code || '')
const message = computed(() => props.envelope?.error?.message || props.error?.message || '')
const httpRequestId = computed(
  () => props.envelope?.request_id || props.envelope?.error?.request_id || ''
)
const toolRequestId = computed(() => data.value?.request_id || '')

const title = computed(() => {
  if (props.outcome === 'EXECUTED') return '授权通过，工具执行成功'
  if (props.outcome === 'FAILED') return '授权通过，但工具执行失败'
  if (props.outcome === 'DENIED') return '授权拒绝'
  if (props.outcome === 'UNKNOWN') return '执行结果未知'
  if (props.outcome === 'ERROR') return 'API 请求失败'
  return '等待一次 Gateway 调用'
})

const subtitle = computed(() => {
  if (props.outcome === 'EXECUTED') return 'Gateway 已放行，Mock Tool 返回以下结果。'
  if (props.outcome === 'FAILED') return 'Gateway 已放行，工具执行阶段报错。'
  if (props.outcome === 'DENIED') return 'Gateway 拒绝本次请求，工具未执行。'
  if (props.outcome === 'UNKNOWN') return '授权通过，工具是否完成未知。'
  if (props.outcome === 'ERROR') return '未取得有效响应。'
  return '配置权限并验签后，手动发起一次调用。'
})

const authorizationLabel = computed(() => {
  if (props.outcome === 'ERROR' || props.outcome === 'IDLE') return '未判定'
  return props.authorized ? '通过' : '拒绝'
})

const executionLabel = computed(() => {
  if (props.outcome === 'EXECUTED') return '执行成功'
  if (props.outcome === 'FAILED') return '执行失败'
  if (props.outcome === 'UNKNOWN') return '结果未知'
  if (props.outcome === 'DENIED') return '未执行'
  return '未返回'
})

const resultText = computed(() => {
  if (!data.value) return ''
  const value = data.value.result
  if (value === null || value === undefined) return ''
  return typeof value === 'string' ? value : formatJson(value)
})

const hasRealResult = computed(() => props.outcome === 'EXECUTED' && resultText.value !== '')
const needsReason = computed(() =>
  ['DENIED', 'FAILED', 'UNKNOWN', 'ERROR'].includes(props.outcome)
)
const reasonLabel = computed(() => {
  if (props.outcome === 'DENIED') return '拒绝原因'
  if (props.outcome === 'ERROR') return '请求错误'
  return '工具错误信息'
})
const rawDetails = computed(() => {
  if (props.envelope) return formatJson(props.envelope)
  if (props.error) return formatJson(props.error)
  return '暂无响应数据'
})

const copyPayload = computed(() => {
  if (hasRealResult.value) return resultText.value
  if (code.value) return `${code.value}: ${message.value}`.trim()
  return message.value
})

const contextTool = computed(() => props.tool || '未提供')
const contextAction = computed(() => props.action || '默认动作')
const contextRequestId = computed(() => toolRequestId.value || '未返回')

</script>

<template>
  <section class="gateway-result" :class="`result-${outcome.toLowerCase()}`">
    <div v-if="!ready" class="result-empty-state">
      <div class="idle-mark">◎</div>
      <div>
        <h3>先完成签发或验证</h3>
        <p>取得 Token 后，这里展示 Gateway 授权判定与工具执行结果。</p>
      </div>
    </div>

    <div v-else-if="loading" class="result-loading" aria-live="polite">
      <span class="loading-spinner" aria-hidden="true" />
      <div>
        <div class="hero-eyebrow">GATEWAY REQUEST IN PROGRESS</div>
        <h3>正在提交工具调用请求……</h3>
        <p>等待 Gateway 返回判定与执行结果。</p>
      </div>
    </div>

    <template v-else>
      <div v-if="stale" class="stale-note">
        参数或 Token 已变更；以下是上一次调用的结果。
      </div>

      <div class="result-hero">
        <div class="hero-copy">
          <div class="hero-eyebrow">Gateway 最终判定</div>
          <h3>{{ title }}</h3>
          <p>{{ subtitle }}</p>
          <div class="verdict-row">
            <span class="verdict auth" :class="{ deny: authorizationLabel === '拒绝', muted: authorizationLabel === '未判定' }">
              授权 · {{ authorizationLabel }}
            </span>
            <span class="verdict execution" :class="{ fail: ['执行失败', '结果未知'].includes(executionLabel), muted: executionLabel === '未返回' }">
              执行 · {{ executionLabel }}
            </span>
            <StatusTag v-if="executionStatus" :status="executionStatus" />
          </div>
        </div>
        <div class="hero-mark" aria-hidden="true">
          {{
            outcome === 'EXECUTED'
              ? '✓'
              : outcome === 'DENIED' || outcome === 'ERROR'
                ? '×'
                : outcome === 'IDLE'
                  ? '·'
                  : '!'
          }}
        </div>
      </div>

      <div v-if="outcome !== 'IDLE'" class="result-context">
        <span><em>Tool</em><strong class="mono">{{ contextTool }}</strong></span>
        <span><em>Action</em><strong class="mono">{{ contextAction }}</strong></span>
        <span class="context-request"><em>request_id</em><strong class="mono">{{ contextRequestId }}</strong></span>
      </div>

      <div v-if="outcome === 'IDLE'" class="result-placeholder">
        还没有调用结果；确认下方操作后发起请求。
      </div>

      <div v-else-if="hasRealResult" class="tool-output-card">
        <div class="output-head">
          <span>Mock Tool 返回内容</span>
          <em>真实响应 · data.result</em>
        </div>
        <pre class="tool-output">{{ resultText }}</pre>
      </div>

      <div v-else-if="outcome === 'EXECUTED'" class="result-placeholder">
        工具执行完成，但后端没有返回可展示的 result 内容。
      </div>

      <div v-if="needsReason" class="reason-card">
        <div class="reason-head">
          <span>{{ reasonLabel }}</span>
          <code v-if="code">{{ code }}</code>
        </div>
        <p>{{ message || '后端未返回原因文本。' }}</p>
      </div>

      <div v-if="outcome !== 'IDLE'" class="result-actions">
        <button
          type="button"
          class="result-action"
          :disabled="!copyPayload"
          @click="emit('copy', copyPayload, outcome === 'EXECUTED' ? '工具输出' : '结果详情')"
        >
          复制结果
        </button>
        <button type="button" class="result-action" @click="emit('retry')">再次发起测试</button>
      </div>

      <el-collapse class="tech-collapse">
        <el-collapse-item title="技术详情：request_id 与原始响应" name="tech">
          <div class="tech-grid">
            <div><span>HTTP 请求 request_id</span><strong class="mono">{{ httpRequestId || '未返回' }}</strong></div>
            <div><span>工具调用 request_id</span><strong class="mono">{{ toolRequestId || '未返回' }}</strong></div>
            <div><span>execution_status</span><strong class="mono">{{ executionStatus || '未返回' }}</strong></div>
            <div><span>executed</span><strong class="mono">{{ data ? String(data.executed) : '未返回' }}</strong></div>
          </div>
          <pre class="json-block raw-block">{{ rawDetails }}</pre>
        </el-collapse-item>
      </el-collapse>
    </template>
  </section>
</template>

<style scoped>
.gateway-result {
  min-width: 0;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: linear-gradient(180deg, rgba(230, 237, 246, 0.55), rgba(228, 235, 246, 0.55));
  padding: 18px;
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
.result-executed {
  border-color: rgba(122, 218, 172, 0.48);
}
.result-denied,
.result-error {
  border-color: rgba(225, 125, 125, 0.48);
}
.result-failed,
.result-unknown {
  border-color: rgba(224, 186, 121, 0.48);
}
.result-empty-state {
  display: flex;
  align-items: center;
  gap: 14px;
  min-height: 140px;
  color: var(--text-secondary);
}
.result-loading {
  display: flex;
  align-items: center;
  gap: 15px;
  min-height: 160px;
  padding: 6px 2px;
}
.result-loading h3 {
  margin: 5px 0 5px;
  color: var(--text-primary);
  font-size: 22px;
}
.result-loading p {
  margin: 0;
  color: var(--text-secondary);
  font-size: 15px;
  line-height: 1.65;
}
.loading-spinner {
  width: 34px;
  height: 34px;
  flex: 0 0 auto;
  border: 2px solid rgba(127, 168, 225, 0.48);
  border-top-color: #80a7e1;
  border-radius: 50%;
  animation: result-spin 0.8s linear infinite;
}
@keyframes result-spin {
  to {
    transform: rotate(360deg);
  }
}
.idle-mark {
  width: 42px;
  height: 42px;
  flex: 0 0 auto;
  display: grid;
  place-items: center;
  border: 1px dashed var(--border);
  border-radius: 50%;
  color: #104083;
  font-size: 25px;
}
.result-empty-state h3 {
  margin: 0 0 5px;
  font-size: 20px;
  color: var(--text-primary);
}
.result-empty-state p {
  margin: 0;
  max-width: 560px;
  font-size: 15px;
  line-height: 1.65;
}
.stale-note {
  margin-bottom: 14px;
  padding: 8px 10px;
  border-left: 2px solid rgba(224, 186, 121, 0.75);
  background: rgba(248, 244, 236, 0.11);
  color: #795716;
  font-size: 14px;
  line-height: 1.6;
}
.result-hero {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 18px;
}
.hero-eyebrow {
  color: var(--muted);
  font-size: 14px;
  letter-spacing: 0.08em;
}
.result-hero h3 {
  margin: 5px 0 7px;
  color: var(--text-primary);
  font-size: 25px;
  line-height: 1.3;
}
.result-hero p {
  margin: 0;
  color: var(--text-secondary);
  font-size: 16px;
  line-height: 1.65;
}
.hero-mark {
  width: 42px;
  height: 42px;
  flex: 0 0 auto;
  display: grid;
  place-items: center;
  border-radius: 50%;
  border: 1px solid rgba(122, 218, 172, 0.48);
  color: #1a7143;
  font-size: 25px;
  background: rgba(235, 248, 242, 0.11);
}
.result-denied .hero-mark,
.result-error .hero-mark {
  color: #831010;
  border-color: rgba(225, 125, 125, 0.48);
  background: rgba(249, 238, 238, 0.11);
}
.result-failed .hero-mark,
.result-unknown .hero-mark {
  color: #7c510f;
  border-color: rgba(224, 186, 121, 0.48);
  background: rgba(248, 244, 236, 0.11);
}
.verdict-row {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  align-items: center;
  margin-top: 13px;
}
.verdict {
  display: inline-flex;
  align-items: center;
  min-height: 24px;
  padding: 0 9px;
  border: 1px solid rgba(122, 218, 172, 0.48);
  border-radius: 4px;
  color: #1a7143;
  background: rgba(235, 248, 242, 0.09);
  font-size: 14px;
}
.verdict.deny,
.verdict.fail {
  color: #831010;
  border-color: rgba(225, 125, 125, 0.48);
  background: rgba(249, 238, 238, 0.09);
}
.verdict.muted {
  color: var(--muted);
  border-color: var(--border);
  background: transparent;
}
.result-context {
  display: flex;
  align-items: baseline;
  gap: 9px 16px;
  flex-wrap: wrap;
  margin-top: 13px;
  padding: 9px 11px;
  border: 1px solid rgba(141, 166, 200, 0.48);
  border-radius: 6px;
  background: rgba(228, 236, 245, 0.55);
}
.result-context span {
  display: flex;
  align-items: baseline;
  gap: 6px;
  min-width: 0;
}
.result-context em {
  color: var(--muted);
  font-style: normal;
  font-size: 14px;
}
.result-context strong {
  color: var(--text-secondary);
  font-size: 14px;
  font-weight: 500;
  overflow-wrap: anywhere;
}
.result-context .context-request {
  min-width: 220px;
  flex: 1 1 260px;
}
.result-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin-top: 15px;
}
.result-action {
  min-height: 28px;
  padding: 0 10px;
  border: 1px solid rgba(126, 166, 222, 0.48);
  border-radius: 5px;
  background: rgba(233, 239, 247, 0.11);
  color: #114488;
  font-size: 14px;
  cursor: pointer;
}
.result-action:hover {
  border-color: rgba(128, 170, 225, 0.55);
  background: rgba(235, 240, 248, 0.19);
}
.result-action:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.action-note {
  color: var(--muted);
  font-size: 14px;
  line-height: 1.5;
}
.result-placeholder {
  margin-top: 16px;
  padding: 12px 14px;
  border: 1px dashed var(--border);
  border-radius: 7px;
  color: var(--muted);
  font-size: 15px;
  line-height: 1.65;
}
.tool-output-card {
  margin-top: 17px;
  border: 1px solid rgba(122, 218, 172, 0.48);
  border-radius: 8px;
  overflow: hidden;
  background: rgba(228, 237, 245, 0.55);
}
.output-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  padding: 9px 12px;
  border-bottom: 1px solid rgba(122, 218, 172, 0.48);
  color: #1f7346;
  font-size: 15px;
  font-weight: 600;
}
.output-head em {
  color: var(--muted);
  font-style: normal;
  font-size: 14px;
  font-weight: 400;
}
.tool-output {
  margin: 0;
  padding: 16px;
  min-height: 72px;
  color: #124f93;
  font-family: ui-monospace, 'Cascadia Code', Consolas, monospace;
  font-size: 18px;
  line-height: 1.75;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  max-height: 260px;
  overflow: auto;
}
.reason-card {
  margin-top: 17px;
  border: 1px solid rgba(225, 125, 125, 0.48);
  border-radius: 8px;
  padding: 12px 14px;
  background: rgba(249, 238, 238, 0.07);
}
.result-failed .reason-card,
.result-unknown .reason-card {
  border-color: rgba(224, 186, 121, 0.48);
  background: rgba(248, 244, 236, 0.07);
}
.reason-head {
  display: flex;
  align-items: baseline;
  gap: 10px;
  flex-wrap: wrap;
  color: var(--text-secondary);
  font-size: 14px;
}
.reason-head code {
  color: #831010;
  font-size: 14px;
}
.reason-card p {
  margin: 7px 0 0;
  color: var(--text-primary);
  font-size: 16px;
  line-height: 1.65;
  overflow-wrap: anywhere;
}
.tech-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px 16px;
  margin-bottom: 10px;
}
.tech-grid span {
  display: block;
  color: var(--muted);
  font-size: 14px;
  margin-bottom: 2px;
}
.tech-grid strong {
  display: block;
  color: var(--text-secondary);
  font-size: 14px;
  font-weight: 500;
  overflow-wrap: anywhere;
}
.raw-block {
  max-height: 220px;
  color: #144385;
}
.mono {
  font-family: ui-monospace, 'Cascadia Code', Consolas, monospace;
}
:deep(.el-collapse) {
  margin-top: 14px;
  border-top-color: var(--border);
  border-bottom-color: var(--border);
}
:deep(.el-collapse-item__header) {
  background: transparent;
  color: var(--muted);
  font-size: 14px;
  border-bottom-color: var(--border);
}
:deep(.el-collapse-item__wrap) {
  background: transparent;
  border-bottom-color: var(--border);
}
:deep(.el-collapse-item__content) {
  padding-bottom: 12px;
}
@media (max-width: 760px) {
  .result-hero {
    gap: 10px;
  }
  .result-hero h3 {
    font-size: 22px;
  }
  .hero-mark {
    width: 34px;
    height: 34px;
    font-size: 21px;
  }
  .tech-grid {
    grid-template-columns: 1fr;
  }
  .tool-output {
    font-size: 16px;
    padding: 12px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .loading-spinner {
    animation: none;
    border-top-color: rgba(127, 168, 225, 0.55);
  }
}
</style>
