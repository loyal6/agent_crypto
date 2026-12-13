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
          {{ checkpoints.length }} 个检查点；签名状态由 Merkle API 返回。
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
        <p>后端尚未返回签名检查点。</p>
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
                <span v-else class="not-provided">未验证（点击验证）</span>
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
          <p class="cp-note">签名是否有效以 Merkle Proof API 为准。</p>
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
    </template>
  </section>
</template>

<style scoped>
.panel {
  border: 1px solid var(--border);
  border-radius: 12px;
  background: linear-gradient(180deg, rgba(230, 235, 245, 0.55), rgba(228, 235, 245, 0.55));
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
  font-size: 13px;
  letter-spacing: 0.18em;
  font-weight: 700;
}
h2 {
  margin: 0;
  font-size: 24px;
}
.panel-sub {
  margin: 7px 0 0;
  color: var(--text-secondary);
  font-size: 13px;
  line-height: 1.6;
}
.panel-sub code {
  color: #113c88;
  font-size: 12px;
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
  background: linear-gradient(90deg, rgba(230, 236, 245, 0.55), rgba(232, 236, 244, 0.55), rgba(230, 236, 245, 0.55));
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
  font-size: 13px;
}
.empty-state strong {
  display: block;
  color: var(--text-primary);
  font-size: 14px;
}
.empty-state p {
  margin: 4px 0 0;
  line-height: 1.55;
}
.empty-code {
  color: #2c3f5a;
  border: 1px solid var(--border);
  border-radius: 6px;
  padding: 7px 6px;
  font-size: 12px;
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
  background: rgba(228, 234, 245, 0.55);
}
.cp-list li + li {
  border-top: 1px solid rgba(130, 153, 197, 0.65);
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
  background: rgba(238, 242, 249, 0.09);
}
.cp-row.selected {
  background: rgba(238, 242, 249, 0.19);
  box-shadow: 0 8px 20px rgba(15, 23, 42, 0.10);
}
.cp-range {
  grid-area: range;
  color: #113e8a;
  font-size: 12px;
  align-self: center;
}
.cp-id {
  grid-area: id;
  font-size: 12px;
  color: #13428b;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.cp-count {
  grid-area: count;
  color: var(--muted);
  font-size: 12px;
}
.cp-time {
  grid-area: time;
  color: #343e4b;
  font-size: 12px;
}
.cp-detail {
  min-width: 0;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: rgba(228, 234, 245, 0.49);
  padding: 11px 12px;
}
.detail-title {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  color: var(--muted);
  font-size: 12px;
  letter-spacing: 0.12em;
  border-bottom: 1px solid rgba(130, 153, 197, 0.65);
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
  font-size: 12px;
  margin-bottom: 2px;
}
.cp-fields dd {
  margin: 0;
  font-size: 12px;
  line-height: 1.45;
  overflow-wrap: anywhere;
}
.cp-fields dd small {
  color: var(--muted);
  font-size: 12px;
}
.break {
  word-break: break-all;
}
.not-provided {
  color: var(--muted);
  font-size: 12px;
}
.sig-source {
  display: block;
  color: #353e4b;
  margin-top: 3px;
}
.sig-value {
  color: #264470;
}
.cp-note,
.read-only-note {
  margin: 9px 0 0;
  color: #353e4b;
  font-size: 12px;
  line-height: 1.55;
}
.raw-json {
  margin-top: 9px;
  border-top: 1px solid rgba(130, 153, 197, 0.65);
  padding-top: 7px;
}
.raw-json summary {
  color: var(--text-secondary);
  font-size: 12px;
  cursor: pointer;
}
.raw-json pre {
  margin: 7px 0 0;
  max-height: 180px;
  overflow: auto;
  color: #264470;
  font-size: 12px;
  line-height: 1.5;
}
.copy {
  margin-top: 6px;
  border: 1px solid var(--border);
  border-radius: 4px;
  background: transparent;
  color: #103e85;
  font-size: 12px;
  padding: 1px 6px;
  cursor: pointer;
}
.empty-detail {
  display: grid;
  align-content: center;
  min-height: 180px;
  color: var(--text-secondary);
  font-size: 13px;
}
.empty-detail strong {
  color: var(--text-primary);
  font-size: 14px;
}
.empty-detail p {
  margin: 5px 0 0;
  line-height: 1.55;
}
.read-only-note code {
  color: #113c88;
  font-size: 12px;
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
