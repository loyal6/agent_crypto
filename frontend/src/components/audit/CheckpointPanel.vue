<script setup lang="ts">
import { computed } from 'vue'
import { ElMessage } from 'element-plus'
import type { AuditCheckpoint } from '@/api/types'
import StatusTag from '@/components/common/StatusTag.vue'
import { auditTime, formatJson, shortHash } from '@/utils/audit-center'

const props = defineProps<{
  checkpoints: AuditCheckpoint[]
  loading: boolean
  error: string
  selectedId: string
  signatureStatus: string | null
}>()

const emit = defineEmits<{
  (event: 'select', value: AuditCheckpoint): void
  (event: 'refresh'): void
}>()

const selected = computed(
  () => props.checkpoints.find((checkpoint) => checkpoint.checkpoint_id === props.selectedId) || null
)
const selectedJson = computed(() => (selected.value ? formatJson(selected.value) : ''))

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
  await copy(selectedJson.value, '检查点 JSON')
}
</script>

<template>
  <section class="checkpoints panel">
    <header class="panel-head">
      <div>
        <p class="eyebrow">03B · SIGNED CHECKPOINTS</p>
        <h2>签名检查点</h2>
        <p class="panel-sub">
          {{ checkpoints.length }} 个真实检查点。列表 API 不返回签名状态；只有 Merkle API 返回
          <code>signature_status</code> 时才展示可确认结果。
        </p>
      </div>
      <el-button size="small" :loading="loading" @click="emit('refresh')">刷新</el-button>
    </header>

    <el-alert v-if="error" type="error" :closable="false" show-icon :title="error" class="cp-alert" />

    <div v-if="loading" class="cp-loading">
      <div v-for="index in 4" :key="index" class="cp-skeleton"></div>
    </div>

    <div v-else-if="checkpoints.length === 0" class="empty-state">
      <span class="empty-code">SIG</span>
      <div>
        <strong>尚无签名检查点</strong>
        <p>后端尚未返回检查点。本页面不会自动封存或创建检查点。</p>
      </div>
    </div>

    <template v-else>
      <div class="checkpoint-grid">
        <ul class="cp-list" aria-label="签名检查点列表">
          <li v-for="checkpoint in checkpoints" :key="checkpoint.checkpoint_id">
            <button
              type="button"
              class="cp-row"
              :class="{ selected: checkpoint.checkpoint_id === selectedId }"
              @click="emit('select', checkpoint)"
            >
              <span class="cp-range mono">{{ checkpoint.start }}–{{ checkpoint.end }}</span>
              <span class="cp-id mono" :title="checkpoint.checkpoint_id">{{ shortHash(checkpoint.checkpoint_id, 8, 6) }}</span>
              <span class="cp-count mono">{{ checkpoint.count }} leaves</span>
              <span class="cp-time">{{ auditTime(checkpoint.created_at).slice(5, 16) }}</span>
            </button>
          </li>
        </ul>

        <div v-if="selected" class="cp-detail">
          <div class="detail-title">
            <span>CHECKPOINT DETAIL</span>
            <span class="mono">{{ shortHash(selected.checkpoint_id, 10, 8) }}</span>
          </div>
          <dl class="cp-fields">
            <div class="wide">
              <dt>Checkpoint ID</dt>
              <dd class="mono break">{{ selected.checkpoint_id }}</dd>
            </div>
            <div><dt>Start Seq</dt><dd class="mono">{{ selected.start }}</dd></div>
            <div><dt>End Seq</dt><dd class="mono">{{ selected.end }} <small>exclusive</small></dd></div>
            <div><dt>Tree Size</dt><dd class="mono">{{ selected.count }}</dd></div>
            <div><dt>Created</dt><dd class="mono">{{ auditTime(selected.created_at) }}</dd></div>
            <div class="wide">
              <dt>Merkle Root</dt>
              <dd class="mono break">{{ selected.root }}</dd>
            </div>
            <div class="wide">
              <dt>Head Hash</dt>
              <dd class="mono break">{{ selected.head }}</dd>
            </div>
            <div><dt>Sig Alg</dt><dd class="mono">{{ selected.sig_alg }}</dd></div>
            <div>
              <dt>Signature Status</dt>
              <dd>
                <StatusTag v-if="signatureStatus" :status="signatureStatus" />
                <span v-else class="not-provided">未提供（该检查点响应无签名状态）</span>
                <small v-if="signatureStatus" class="sig-source">来自 Merkle Proof API</small>
              </dd>
            </div>
            <div class="wide">
              <dt>Ed25519 Key ID</dt>
              <dd class="mono break">{{ selected.key_id }}</dd>
            </div>
            <div class="wide">
              <dt>Signature</dt>
              <dd class="mono break sig-value">{{ shortHash(selected.sig, 24, 15) }}</dd>
            </div>
          </dl>
          <p class="cp-note">
            检查点元数据存在签名与公钥标识，不等于签名已经通过验证；签名是否有效以真实 Merkle Proof API 的
            <code>signature_status</code> 为准。
          </p>
          <details class="raw-json">
            <summary>原始检查点 JSON</summary>
            <button class="copy" type="button" @click="copyJson">复制 JSON</button>
            <pre>{{ selectedJson }}</pre>
          </details>
        </div>
        <div v-else class="cp-detail empty-detail">
          <strong>尚未选择检查点</strong>
          <p>从左侧列表选择一个检查点，查看范围、Merkle Root、签名元数据。</p>
        </div>
      </div>
      <p class="read-only-note">本阶段默认只读：页面不会自动调用 <code>POST /api/audit/checkpoint</code> 创建新检查点。</p>
    </template>
  </section>
</template>

<style scoped>
.panel {
  border: 1px solid var(--border);
  border-radius: 12px;
  background: linear-gradient(180deg, rgba(17, 26, 41, 0.96), rgba(12, 20, 33, 0.96));
  padding: 20px;
  min-width: 0;
}
.panel-head {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  align-items: flex-start;
  flex-wrap: wrap;
}
.eyebrow {
  margin: 0 0 6px;
  color: var(--brand);
  font-size: 11px;
  letter-spacing: 0.18em;
  font-weight: 700;
}
h2 {
  margin: 0;
  font-size: 21px;
}
.panel-sub {
  margin: 7px 0 0;
  color: var(--text-secondary);
  font-size: 11.5px;
  line-height: 1.6;
}
.panel-sub code {
  color: #9fc2ff;
  font-size: 10.5px;
}
.cp-alert {
  margin-top: 14px;
}
.cp-loading {
  display: grid;
  gap: 7px;
  margin-top: 14px;
}
.cp-skeleton {
  height: 28px;
  border-radius: 6px;
  background: linear-gradient(90deg, rgba(20, 32, 51, 0.8), rgba(34, 48, 74, 0.45), rgba(20, 32, 51, 0.8));
  background-size: 200% 100%;
  animation: shimmer 1.4s infinite;
}
@keyframes shimmer { to { background-position: -200% 0; } }
.empty-state {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-top: 14px;
  padding: 18px;
  border: 1px dashed var(--border);
  border-radius: 8px;
  color: var(--text-secondary);
  font-size: 11.5px;
}
.empty-state strong {
  display: block;
  color: var(--text-primary);
  font-size: 12.5px;
}
.empty-state p {
  margin: 4px 0 0;
  line-height: 1.55;
}
.empty-code {
  color: #6f8db9;
  border: 1px solid var(--border);
  border-radius: 6px;
  padding: 7px 6px;
  font-size: 9px;
}
.checkpoint-grid {
  display: grid;
  grid-template-columns: minmax(190px, 0.8fr) minmax(0, 1.6fr);
  gap: 12px;
  margin-top: 14px;
  min-width: 0;
}
.cp-list {
  list-style: none;
  margin: 0;
  padding: 0;
  max-height: 390px;
  overflow-y: auto;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: rgba(8, 14, 24, 0.5);
}
.cp-list li + li {
  border-top: 1px solid rgba(34, 48, 74, 0.65);
}
.cp-row {
  display: grid;
  grid-template-columns: 64px minmax(0, 1fr) auto;
  grid-template-areas:
    'range id count'
    'range time time';
  gap: 2px 7px;
  width: 100%;
  padding: 8px 9px;
  border: 0;
  background: transparent;
  color: var(--text-primary);
  text-align: left;
  cursor: pointer;
}
.cp-row:hover {
  background: rgba(76, 141, 255, 0.07);
}
.cp-row.selected {
  background: rgba(76, 141, 255, 0.14);
  box-shadow: inset 2px 0 0 var(--brand);
}
.cp-range {
  grid-area: range;
  color: #a9c9ff;
  font-size: 10px;
  align-self: center;
}
.cp-id {
  grid-area: id;
  font-size: 9.5px;
  color: #c4d8f7;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.cp-count {
  grid-area: count;
  color: var(--muted);
  font-size: 9px;
}
.cp-time {
  grid-area: time;
  color: #687b96;
  font-size: 9px;
}
.cp-detail {
  min-width: 0;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: rgba(8, 14, 24, 0.36);
  padding: 11px 12px;
}
.detail-title {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  color: var(--muted);
  font-size: 9px;
  letter-spacing: 0.12em;
  border-bottom: 1px solid rgba(34, 48, 74, 0.65);
  padding-bottom: 8px;
  margin-bottom: 9px;
}
.cp-fields {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 7px 12px;
  margin: 0;
}
.cp-fields > .wide {
  grid-column: 1 / -1;
}
.cp-fields dt {
  color: var(--muted);
  font-size: 9px;
  margin-bottom: 2px;
}
.cp-fields dd {
  margin: 0;
  font-size: 10px;
  line-height: 1.45;
  overflow-wrap: anywhere;
}
.cp-fields dd small {
  color: var(--muted);
  font-size: 8.5px;
}
.break {
  word-break: break-all;
}
.not-provided {
  color: var(--muted);
  font-size: 9.5px;
}
.sig-source {
  display: block;
  color: #6f8099;
  margin-top: 3px;
}
.sig-value {
  color: #a9c0e2;
}
.cp-note,
.read-only-note {
  margin: 9px 0 0;
  color: #6f8099;
  font-size: 9.5px;
  line-height: 1.55;
}
.raw-json {
  margin-top: 9px;
  border-top: 1px solid rgba(34, 48, 74, 0.65);
  padding-top: 7px;
}
.raw-json summary {
  color: var(--text-secondary);
  font-size: 10px;
  cursor: pointer;
}
.raw-json pre {
  margin: 7px 0 0;
  max-height: 180px;
  overflow: auto;
  color: #a9c0e2;
  font-size: 9px;
  line-height: 1.5;
}
.copy {
  margin-top: 6px;
  border: 1px solid var(--border);
  border-radius: 4px;
  background: transparent;
  color: #8ab8ff;
  font-size: 9px;
  padding: 1px 6px;
  cursor: pointer;
}
.empty-detail {
  display: grid;
  align-content: center;
  min-height: 180px;
  color: var(--text-secondary);
  font-size: 11px;
}
.empty-detail strong {
  color: var(--text-primary);
  font-size: 12.5px;
}
.empty-detail p {
  margin: 5px 0 0;
  line-height: 1.55;
}
.read-only-note code {
  color: #9fc2ff;
  font-size: 9px;
}
@media (max-width: 1180px) {
  .checkpoint-grid {
    grid-template-columns: 1fr;
  }
  .cp-list {
    max-height: 230px;
  }
}
@media (max-width: 760px) {
  .panel {
    padding: 14px;
  }
  .cp-fields {
    grid-template-columns: 1fr;
  }
}
</style>
