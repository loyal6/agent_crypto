<script setup lang="ts">
import { computed } from 'vue'
import { ElDrawer, ElMessage } from 'element-plus'
import type { AuditEvent } from '@/api/types'
import {
  auditTime,
  decisionLabel,
  decisionTone,
  EVENT_TYPE_NOT_PROVIDED,
  formatJson,
  sanitizeAuditPayload,
  shortHash
} from '@/utils/audit-center'
import StatusTag from '@/components/common/StatusTag.vue'

const props = defineProps<{
  event: AuditEvent | null
  visible: boolean
}>()

const emit = defineEmits<{ (event: 'close'): void }>()

const rawJson = computed(() =>
  props.event ? formatJson(sanitizeAuditPayload(props.event)) : ''
)
const eventLabel = computed(() => (props.event ? `#${props.event.seq} · ${props.event.tool}` : '审计事件'))

async function copy(value: string | null | undefined, label: string): Promise<void> {
  if (!value) return
  try {
    await navigator.clipboard.writeText(value)
    ElMessage.success(`已复制 ${label}`)
  } catch {
    ElMessage.warning('浏览器拒绝访问剪贴板')
  }
}

async function copyJson(): Promise<void> {
  await copy(rawJson.value, '原始 JSON')
}
</script>

<template>
  <ElDrawer
    :model-value="visible"
    direction="rtl"
    size="min(600px, 96vw)"
    :with-header="false"
    class="audit-detail-drawer"
    @close="emit('close')"
  >
    <div v-if="event" class="detail-shell">
      <header class="detail-head">
        <div>
          <p class="eyebrow">EVENT DETAIL</p>
          <h2>{{ eventLabel }}</h2>
          <p class="detail-sub">原始审计字段，未展示完整授权 Token、私钥或 HMAC 密钥。</p>
        </div>
        <button class="close-btn" type="button" aria-label="关闭详情" @click="emit('close')">×</button>
      </header>

      <div class="detail-body">
        <section class="detail-section">
          <h3>关联与阶段</h3>
          <dl class="detail-grid">
            <div><dt>Seq</dt><dd class="mono">{{ event.seq }}</dd></div>
            <div class="wide">
              <dt>Request ID（工具调用）</dt>
              <dd class="mono break">
                {{ event.request_id || '未提供' }}
                <button v-if="event.request_id" class="copy" type="button" @click="copy(event.request_id, 'request_id')">复制</button>
              </dd>
            </div>
            <div><dt>Time</dt><dd class="mono">{{ auditTime(event.requested_at) }}</dd></div>
            <div><dt>Event Type</dt><dd class="muted">{{ EVENT_TYPE_NOT_PROVIDED }}</dd></div>
            <div><dt>Tool</dt><dd class="mono">{{ event.tool || '未提供' }}</dd></div>
            <div><dt>Action</dt><dd class="mono">{{ event.action || '未提供' }}</dd></div>
            <div><dt>Scope</dt><dd class="mono">{{ event.scope || '未提供' }}</dd></div>
            <div><dt>Validation</dt><dd><StatusTag :status="event.validation_result" /></dd></div>
            <div>
              <dt>Decision</dt>
              <dd><span class="decision" :class="`tone-${decisionTone(event.decision)}`">{{ decisionLabel(event.decision) }}</span></dd>
            </div>
            <div><dt>Execution</dt><dd class="mono">{{ event.execution_status || '未提供' }}</dd></div>
            <div class="wide"><dt>Reason</dt><dd>{{ event.reason || '未提供' }}</dd></div>
          </dl>
          <p class="type-note">
            后端事件模型没有 <code>event_type</code> 字段；页面不合成该值，阶段信息以
            <code>validation_result</code>、<code>decision</code>、<code>execution_status</code> 原始字段为准。
            <code>request_id</code> 是工具调用及审计关联 ID，不是 HTTP envelope 的 request_id。
          </p>
        </section>

        <section class="detail-section">
          <h3>身份与摘要</h3>
          <dl class="detail-grid">
            <div><dt>Log ID</dt><dd class="mono break">{{ shortHash(event.log_id, 14, 8) }}</dd></div>
            <div><dt>Agent ID</dt><dd class="mono break">{{ event.agent_id || '未提供' }}</dd></div>
            <div><dt>JTI</dt><dd class="mono break">{{ event.jti || '未提供' }}</dd></div>
          </dl>
          <div class="long-field">
            <span class="field-label">args_digest</span>
            <code>{{ event.args_digest || '未提供' }}</code>
            <button v-if="event.args_digest" class="copy" type="button" @click="copy(event.args_digest, 'args_digest')">复制</button>
          </div>
          <div class="long-field">
            <span class="field-label">token_fingerprint</span>
            <code>{{ event.token_fingerprint || '未提供' }}</code>
            <button v-if="event.token_fingerprint" class="copy" type="button" @click="copy(event.token_fingerprint, 'token_fingerprint')">复制</button>
          </div>
          <p class="fingerprint-note">token_fingerprint 是授权 Token 的指纹，不是完整 Token；完整 Token 不进入审计详情。</p>
        </section>

        <section class="detail-section">
          <h3>Hash Chain 字段</h3>
          <div class="long-field">
            <span class="field-label">prev_hash</span>
            <code>{{ event.prev_hash || '未提供' }}</code>
            <button v-if="event.prev_hash" class="copy" type="button" @click="copy(event.prev_hash, 'prev_hash')">复制</button>
          </div>
          <div class="long-field">
            <span class="field-label">current_hash</span>
            <code>{{ event.current_hash || '未提供' }}</code>
            <button v-if="event.current_hash" class="copy" type="button" @click="copy(event.current_hash, 'current_hash')">复制</button>
          </div>
          <p class="fingerprint-note">
            单条记录包含 prev_hash / current_hash 不代表整条日志已验证；请以“完整性验证”区域的后端返回状态为准。
          </p>
        </section>

        <details class="raw-json">
          <summary>原始 JSON（默认折叠，敏感键已脱敏）</summary>
          <div class="raw-actions"><button class="copy" type="button" @click="copyJson">复制 JSON</button></div>
          <pre>{{ rawJson }}</pre>
        </details>
      </div>
    </div>
  </ElDrawer>
</template>

<style scoped>
.detail-shell {
  min-height: 100%;
  background: #0c1422;
  color: var(--text-primary);
}
.detail-head {
  position: sticky;
  top: 0;
  z-index: 2;
  display: flex;
  justify-content: space-between;
  gap: 16px;
  padding: 20px 22px;
  border-bottom: 1px solid var(--border);
  background: rgba(10, 17, 29, 0.96);
  backdrop-filter: blur(10px);
}
.eyebrow {
  margin: 0 0 5px;
  color: var(--brand);
  font-size: 10px;
  letter-spacing: 0.17em;
  font-weight: 700;
}
h2 {
  margin: 0;
  font-size: 19px;
}
.detail-sub {
  margin: 6px 0 0;
  color: var(--text-secondary);
  font-size: 11px;
}
.close-btn {
  width: 30px;
  height: 30px;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: transparent;
  color: var(--text-secondary);
  font-size: 21px;
  line-height: 1;
  cursor: pointer;
}
.close-btn:hover {
  color: var(--text-primary);
  border-color: var(--brand);
}
.detail-body {
  padding: 18px 22px 28px;
}
.detail-section {
  padding: 0 0 18px;
  margin-bottom: 18px;
  border-bottom: 1px solid rgba(34, 48, 74, 0.7);
}
.detail-section h3 {
  margin: 0 0 12px;
  font-size: 12px;
  color: #a9bddb;
  letter-spacing: 0.04em;
}
.detail-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px 16px;
  margin: 0;
}
.detail-grid > div {
  min-width: 0;
}
.detail-grid > .wide {
  grid-column: 1 / -1;
}
dt {
  color: var(--muted);
  font-size: 10px;
  margin-bottom: 4px;
}
dd {
  margin: 0;
  font-size: 12px;
  line-height: 1.5;
  overflow-wrap: anywhere;
}
.muted {
  color: var(--text-secondary);
}
.break {
  word-break: break-all;
}
.decision {
  display: inline-flex;
  border: 1px solid transparent;
  border-radius: 4px;
  padding: 1px 7px;
  font-size: 10px;
  font-weight: 700;
}
.tone-ok { color: #68d9a2; background: rgba(53, 192, 125, 0.12); border-color: rgba(53, 192, 125, 0.3); }
.tone-danger { color: #ff8c8c; background: rgba(239, 99, 99, 0.12); border-color: rgba(239, 99, 99, 0.3); }
.tone-warn { color: #f0b45a; background: rgba(224, 163, 58, 0.11); border-color: rgba(224, 163, 58, 0.3); }
.tone-neutral { color: #9aa9bf; background: rgba(147, 164, 191, 0.08); border-color: rgba(147, 164, 191, 0.22); }
.type-note,
.fingerprint-note {
  margin: 12px 0 0;
  color: var(--muted);
  font-size: 10.5px;
  line-height: 1.65;
}
.type-note code {
  color: #9fc2ff;
  font-size: 10px;
}
.long-field {
  display: grid;
  grid-template-columns: 108px minmax(0, 1fr) auto;
  gap: 8px;
  align-items: start;
  padding: 8px 0;
  border-bottom: 1px dashed rgba(34, 48, 74, 0.6);
}
.long-field:last-of-type {
  border-bottom: none;
}
.field-label {
  color: var(--muted);
  font-size: 10px;
  padding-top: 2px;
}
.long-field code {
  color: #c9dbff;
  font-size: 10px;
  line-height: 1.55;
  overflow-wrap: anywhere;
}
.copy {
  border: 1px solid var(--border);
  border-radius: 4px;
  background: transparent;
  color: #8ab8ff;
  font-size: 10px;
  padding: 1px 6px;
  cursor: pointer;
  white-space: nowrap;
}
.copy:hover {
  border-color: var(--brand);
}
.raw-json {
  margin-top: 4px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: rgba(8, 14, 24, 0.7);
  overflow: hidden;
}
.raw-json summary {
  padding: 10px 12px;
  cursor: pointer;
  color: var(--text-secondary);
  font-size: 11px;
}
.raw-actions {
  padding: 0 12px 8px;
}
.raw-json pre {
  margin: 0;
  padding: 12px;
  max-height: 360px;
  overflow: auto;
  color: #a9c0e2;
  font-size: 10px;
  line-height: 1.55;
  border-top: 1px solid rgba(34, 48, 74, 0.6);
}
@media (max-width: 560px) {
  .detail-body {
    padding: 14px 14px 24px;
  }
  .detail-head {
    padding: 16px 14px;
  }
  .detail-grid {
    grid-template-columns: 1fr;
  }
  .long-field {
    grid-template-columns: 1fr auto;
  }
  .field-label {
    grid-column: 1 / -1;
  }
}
</style>

<style>
.audit-detail-drawer .el-drawer__body {
  padding: 0;
  overflow-y: auto;
}
</style>
