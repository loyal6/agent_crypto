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
          <p class="detail-sub">原始审计字段；Token、私钥与密钥已脱敏。</p>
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
            后端未提供 <code>event_type</code>；阶段按 validation、decision、execution_status 原始字段展示。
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
          <p class="fingerprint-note">token_fingerprint 是 Token 指纹，不包含完整 Token。</p>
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
  background: #e4ebf6;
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
  background: rgba(228, 234, 246, 0.55);
  backdrop-filter: blur(10px);
}
.eyebrow {
  margin: 0 0 5px;
  color: var(--brand);
  font-size: 12px;
  letter-spacing: 0.17em;
  font-weight: 700;
}
h2 {
  margin: 0;
  font-size: 22px;
}
.detail-sub {
  margin: 6px 0 0;
  color: var(--text-secondary);
  font-size: 13px;
}
.close-btn {
  width: 30px;
  height: 30px;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: transparent;
  color: var(--text-secondary);
  font-size: 24px;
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
  border-bottom: 1px solid rgba(130, 153, 197, 0.70);
}
.detail-section h3 {
  margin: 0 0 12px;
  font-size: 14px;
  color: #2c4469;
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
  font-size: 12px;
  margin-bottom: 4px;
}
dd {
  margin: 0;
  font-size: 14px;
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
  font-size: 12px;
  font-weight: 700;
}
.tone-ok { color: #1c6e46; background: rgba(235, 248, 242, 0.16); border-color: rgba(122, 218, 172, 0.48); }
.tone-danger { color: #851010; background: rgba(249, 238, 238, 0.16); border-color: rgba(225, 125, 125, 0.48); }
.tone-warn { color: #7c510f; background: rgba(248, 244, 236, 0.15); border-color: rgba(224, 186, 121, 0.48); }
.tone-neutral { color: #374457; background: rgba(241, 243, 246, 0.11); border-color: rgba(155, 170, 195, 0.48); }
.type-note,
.fingerprint-note {
  margin: 12px 0 0;
  color: var(--muted);
  font-size: 12px;
  line-height: 1.65;
}
.type-note code {
  color: #113c88;
  font-size: 12px;
}
.long-field {
  display: grid;
  grid-template-columns: 108px minmax(0, 1fr) auto;
  gap: 8px;
  align-items: start;
  padding: 8px 0;
  border-bottom: 1px dashed rgba(130, 153, 197, 0.60);
}
.long-field:last-of-type {
  border-bottom: none;
}
.field-label {
  color: var(--muted);
  font-size: 12px;
  padding-top: 2px;
}
.long-field code {
  color: #123b8e;
  font-size: 12px;
  line-height: 1.55;
  overflow-wrap: anywhere;
}
.copy {
  border: 1px solid var(--border);
  border-radius: 4px;
  background: transparent;
  color: #103e85;
  font-size: 12px;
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
  background: rgba(228, 234, 245, 0.55);
  overflow: hidden;
}
.raw-json summary {
  padding: 10px 12px;
  cursor: pointer;
  color: var(--text-secondary);
  font-size: 13px;
}
.raw-actions {
  padding: 0 12px 8px;
}
.raw-json pre {
  margin: 0;
  padding: 12px;
  max-height: 360px;
  overflow: auto;
  color: #264470;
  font-size: 12px;
  line-height: 1.55;
  border-top: 1px solid rgba(130, 153, 197, 0.60);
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
