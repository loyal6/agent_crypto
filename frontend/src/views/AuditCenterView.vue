<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import type { AuditCheckpoint, AuditEvent, AuditVerifyResult, MerkleProof } from '@/api/types'
import { fetchAuditCheckpoints, fetchAuditEvents, fetchMerkleProof, sealAuditCheckpoint, verifyAudit } from '@/api/audit'
import type { AuditEventQuery } from '@/api/audit'
import { useAuthStore } from '@/stores/auth'
import DataSourceTag from '@/components/common/DataSourceTag.vue'
import StatusTag from '@/components/common/StatusTag.vue'
import PrintDataTable from '@/components/common/PrintDataTable.vue'
import AuditEventExplorer from '@/components/audit/AuditEventExplorer.vue'
import AuditEventDetail from '@/components/audit/AuditEventDetail.vue'
import AuditLifecycle from '@/components/audit/AuditLifecycle.vue'
import HashChainPanel from '@/components/audit/HashChainPanel.vue'
import CheckpointPanel from '@/components/audit/CheckpointPanel.vue'
import MerkleProofViewer from '@/components/audit/MerkleProofViewer.vue'
import {
  auditTime,
  auditWindowStats,
  checkpointLeafIndex,
  checkpointRangeEvents,
  classifyProofError,
  decisionLabel,
  describeApiError,
  EMPTY_AUDIT_QUERY,
  lifecycleForRequest,
  proofConsistency,
  type AuditExplorerQuery,
  type ProofErrorView
} from '@/utils/audit-center'

const auth = useAuthStore()

const rawEvents = ref<AuditEvent[]>([])
const eventTotal = ref(0)
const globalTotal = ref(0)
const eventOffset = ref(0)
const eventLimit = ref(200)
const eventLogId = ref('')
const eventsLoading = ref(false)
const eventsError = ref('')
const filters = reactive<AuditExplorerQuery>({ ...EMPTY_AUDIT_QUERY })

const selectedEvent = ref<AuditEvent | null>(null)
const detailVisible = ref(false)
const selectedSeq = computed(() => selectedEvent.value?.seq ?? null)
const lifecycleEvents = ref<AuditEvent[]>([])
const lifecycleRequestId = ref<string | null>(null)
const lifecycleLoading = ref(false)
const lifecycleError = ref('')

const checkpoints = ref<AuditCheckpoint[]>([])
const checkpointsLoading = ref(false)
const checkpointsError = ref('')
const selectedCheckpointId = ref('')
const checkpointEvents = ref<AuditEvent[]>([])
const checkpointEventsLoading = ref(false)
const checkpointEventsError = ref('')
const selectedProofSeq = ref<number | null>(null)
const proof = ref<MerkleProof | null>(null)
const proofLoading = ref(false)
const proofError = ref<ProofErrorView | null>(null)

const verification = ref<AuditVerifyResult | null>(null)
const verificationLoading = ref(false)
const sealing = ref(false)
const verificationError = ref('')
const verifiedAt = ref('')

const serverFiltersActive = computed(
  () => !!filters.requestId.trim() || !!filters.tool || !!filters.decision
)

function serverQuery(offset: number): AuditEventQuery {
  const query: AuditEventQuery = { limit: eventLimit.value, offset }
  if (filters.requestId.trim()) query.request_id = filters.requestId.trim()
  if (filters.tool) query.tool = filters.tool
  if (filters.decision) query.decision = filters.decision
  return query
}

const visibleEvents = computed(() => {
  const seq = filters.seq.trim()
  return rawEvents.value.filter((event) => {
    if (filters.status && event.execution_status !== filters.status) return false
    if (seq && String(event.seq) !== seq) return false
    return true
  })
})

const printAuditRows = computed(() =>
  visibleEvents.value.map((event) => ({
    seq: event.seq,
    time: auditTime(event.requested_at),
    request: event.request_id || '—',
    tool: event.tool,
    validation: event.validation_result,
    decision: decisionLabel(event.decision),
    execution: event.execution_status,
    reason: event.reason ?? '—'
  }))
)

const stats = computed(() =>
  auditWindowStats(rawEvents.value, eventTotal.value, eventOffset.value, eventLimit.value)
)

const selectedCheckpoint = computed(
  () => checkpoints.value.find((checkpoint) => checkpoint.checkpoint_id === selectedCheckpointId.value) || null
)
const checkpointSignatureStatus = computed(() => {
  if (!proof.value) return null
  if (proof.value.checkpoint_id !== selectedCheckpointId.value) return null
  return proof.value.signature_status || null
})
const selectedProofEvent = computed(
  () => checkpointEvents.value.find((event) => event.seq === selectedProofSeq.value) || null
)
const selectedProofLeaf = computed(() =>
  selectedProofEvent.value ? checkpointLeafIndex(selectedCheckpoint.value, selectedProofEvent.value.seq) : null
)

const isLoading = computed(
  () => eventsLoading.value || checkpointsLoading.value || verificationLoading.value || sealing.value
)

async function loadEvents(offset = eventOffset.value): Promise<void> {
  eventsLoading.value = true
  eventsError.value = ''
  try {
    const page = await fetchAuditEvents(serverQuery(offset))
    rawEvents.value = page.events
    eventTotal.value = page.total
    eventOffset.value = page.offset
    eventLimit.value = Math.min(200, Math.max(1, page.limit))
    eventLogId.value = page.log_id
    if (!serverFiltersActive.value) globalTotal.value = page.total
  } catch (error) {
    eventsError.value = describeApiError(error)
  } finally {
    eventsLoading.value = false
  }
}

async function loadCheckpoints(preserveSelection = true, forceEvents = false): Promise<void> {
  checkpointsLoading.value = true
  checkpointsError.value = ''
  try {
    const response = await fetchAuditCheckpoints()
    checkpoints.value = [...response.checkpoints].sort((a, b) => b.created_at - a.created_at)
    const keep = preserveSelection
      ? checkpoints.value.find((checkpoint) => checkpoint.checkpoint_id === selectedCheckpointId.value)
      : null
    const next = keep || checkpoints.value[0] || null
    if (!next) {
      selectedCheckpointId.value = ''
      checkpointEvents.value = []
      selectedProofSeq.value = null
      proof.value = null
      proofError.value = null
      return
    }
    const changed = next.checkpoint_id !== selectedCheckpointId.value
    selectedCheckpointId.value = next.checkpoint_id
    if (changed || forceEvents || checkpointEvents.value.length === 0) {
      clearProof()
      await loadCheckpointEvents(next)
    }
  } catch (error) {
    checkpointsError.value = describeApiError(error)
  } finally {
    checkpointsLoading.value = false
  }
}

async function ensureGlobalTotal(): Promise<number> {
  if (globalTotal.value > 0) return globalTotal.value
  const page = await fetchAuditEvents({ limit: 1, offset: 0 })
  globalTotal.value = page.total
  return page.total
}

async function loadCheckpointEvents(checkpoint: AuditCheckpoint): Promise<void> {
  checkpointEventsLoading.value = true
  checkpointEventsError.value = ''
  try {
    const total = await ensureGlobalTotal()
    const offset = Math.max(0, total - checkpoint.end)
    const limit = Math.min(200, Math.max(1, checkpoint.count))
    const page = await fetchAuditEvents({ limit, offset })
    if (selectedCheckpointId.value !== checkpoint.checkpoint_id) return
    const range = checkpointRangeEvents(page.events, checkpoint)
    checkpointEvents.value = range
    if (range.length !== checkpoint.count) {
      checkpointEventsError.value = `真实事件范围不完整：检查点期望 ${checkpoint.count} 条，API 返回 ${range.length} 条。`
    }
  } catch (error) {
    checkpointEvents.value = []
    checkpointEventsError.value = describeApiError(error)
  } finally {
    checkpointEventsLoading.value = false
  }
}

function clearProof(): void {
  proof.value = null
  proofError.value = null
}

async function selectEvent(event: AuditEvent): Promise<void> {
  selectedEvent.value = event
  detailVisible.value = true
  if (selectedCheckpoint.value && checkpointLeafIndex(selectedCheckpoint.value, event.seq) !== null) {
    selectedProofSeq.value = event.seq
    clearProof()
  } else {
    selectedProofSeq.value = null
    clearProof()
  }
  await loadLifecycle(event.request_id)
}

async function loadLifecycle(requestId: string | null | undefined): Promise<void> {
  lifecycleRequestId.value = requestId || null
  lifecycleEvents.value = []
  lifecycleError.value = ''
  if (!requestId) {
    lifecycleLoading.value = false
    return
  }
  lifecycleLoading.value = true
  try {
    const page = await fetchAuditEvents({ request_id: requestId, limit: 200, offset: 0 })
    if (lifecycleRequestId.value !== requestId) return
    lifecycleEvents.value = lifecycleForRequest(page.events, requestId)
    if (page.total > page.events.length) {
      lifecycleError.value = `该 request_id 有 ${page.total} 条事件，单次最多返回 200 条；当前生命周期不完整。`
    }
  } catch (error) {
    if (lifecycleRequestId.value === requestId) lifecycleError.value = describeApiError(error)
  } finally {
    if (lifecycleRequestId.value === requestId) lifecycleLoading.value = false
  }
}

function onExplorerQuery(query: AuditExplorerQuery): void {
  Object.assign(filters, query)
  void loadEvents(0)
}

function onPage(offset: number): void {
  void loadEvents(offset)
}

function onSelectCheckpoint(checkpoint: AuditCheckpoint): void {
  selectedCheckpointId.value = checkpoint.checkpoint_id
  selectedProofSeq.value =
    selectedEvent.value && checkpointLeafIndex(checkpoint, selectedEvent.value.seq) !== null
      ? selectedEvent.value.seq
      : null
  clearProof()
  void loadCheckpointEvents(checkpoint)
}

function onSelectProofEvent(seq: number): void {
  selectedProofSeq.value = seq
  clearProof()
}

async function runVerification(): Promise<void> {
  verificationLoading.value = true
  verificationError.value = ''
  try {
    verification.value = await verifyAudit()
    verifiedAt.value = auditTime(Date.now() / 1000)
  } catch (error) {
    verificationError.value = describeApiError(error)
  } finally {
    verificationLoading.value = false
  }
}

async function sealAndVerify(): Promise<void> {
  sealing.value = true
  verificationError.value = ''
  try {
    const sealed = await sealAuditCheckpoint()
    if (sealed.checkpoint) {
      ElMessage.success(
        `已封存 seq ${sealed.checkpoint.start}–${sealed.checkpoint.end}，共 ${sealed.checkpoint.count} 条`
      )
    } else {
      ElMessage.info('没有新增审计记录，当前日志已是最新封存状态')
    }
    await loadCheckpoints(false, true)
    await runVerification()
  } catch (error) {
    verificationError.value = describeApiError(error)
  } finally {
    sealing.value = false
  }
}

async function runProof(): Promise<void> {
  const checkpoint = selectedCheckpoint.value
  const event = selectedProofEvent.value
  const leaf = selectedProofLeaf.value
  if (!checkpoint || !event || leaf === null) return
  proofLoading.value = true
  clearProof()
  try {
    const response = await fetchMerkleProof(checkpoint.checkpoint_id, leaf)
    const consistency = proofConsistency(checkpoint, event, response)
    if (!consistency.ok) {
      proofError.value = {
        outcome: 'error',
        title: 'PROOF ERROR · 映射不一致',
        code: 'MAP_MISMATCH',
        status: 0,
        detail: consistency.reason
      }
      return
    }
    proof.value = response
  } catch (error) {
    proofError.value = classifyProofError(error)
  } finally {
    proofLoading.value = false
  }
}

async function refreshAll(): Promise<void> {
  verification.value = null
  verifiedAt.value = ''
  verificationError.value = ''
  clearProof()
  await loadEvents(eventOffset.value)
  await loadCheckpoints(true, true)
}

function resetFilters(): void {
  Object.assign(filters, EMPTY_AUDIT_QUERY)
  void loadEvents(0)
}

function scrollTo(id: string): void {
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

function copySelectedRequest(): void {
  if (!selectedEvent.value?.request_id) return
  navigator.clipboard
    .writeText(selectedEvent.value.request_id)
    .then(() => ElMessage.success('已复制 request_id'))
    .catch(() => ElMessage.warning('浏览器拒绝访问剪贴板'))
}

onMounted(async () => {
  await loadEvents(0)
  await loadCheckpoints(false)
})
</script>

<template>
  <div class="audit-center">
    <header class="hero">
      <div class="hero-main">
        <p class="hero-kicker">PHASE6 · AUDIT CENTER</p>
        <h1>Audit Center <span>审计中心</span></h1>
        <p class="hero-sub">追踪 Agent 工具调用，验证审计记录的完整性与密码学证明。</p>
        <div class="hero-tags">
          <DataSourceTag kind="api" />
          <span class="hero-tag">真实 FastAPI 持久化审计</span>
          <span class="hero-tag mono" v-if="eventLogId">log {{ eventLogId.slice(0, 8) }}…</span>
        </div>
      </div>
      <div class="hero-actions">
        <span class="connection" :class="auth.connected ? 'online' : 'offline'">
          <b></b>{{ auth.connected ? 'API 已连接' : 'API 未连接' }}
        </span>
        <el-button type="primary" :loading="isLoading" @click="refreshAll">刷新</el-button>
      </div>
    </header>

    <div class="status-strip">
      <div class="strip-item">
        <span>当前查询窗口</span>
        <strong>第 {{ stats.page }} / {{ stats.pageCount }} 页</strong>
        <small>本页 {{ stats.loaded }} 条 · 匹配 {{ eventTotal }} 条</small>
      </div>
      <div class="strip-item">
        <span>全局审计记录</span>
        <strong>{{ globalTotal || '—' }}</strong>
        <small>最近一次无筛选 API 查询</small>
      </div>
      <div class="strip-item">
        <span>后端匹配量</span>
        <strong>{{ eventTotal }}</strong>
        <small>{{ serverFiltersActive ? '受服务端筛选影响' : '当前无服务端筛选' }}</small>
      </div>
      <div class="strip-item">
        <span>最近一次完整性验证</span>
        <strong class="verification-state">
          <StatusTag v-if="verification" :status="verification.status" />
          <span v-else>未执行</span>
        </strong>
        <small>{{ verifiedAt || '尚未验证' }}</small>
      </div>
    </div>

    <details class="tech-note">
      <summary>密码学验证范围</summary>
      <p>Hash Chain 检查审计记录之间的链接；Merkle Proof 验证记录是否属于指定检查点；Ed25519 验证检查点签名。</p>
      <p>当前日志与锚点仍处于同一主机信任环境，验证结果不宣称绝对不可篡改。</p>
    </details>

    <nav class="workflow-nav" aria-label="审计工作流">
      <button type="button" @click="scrollTo('audit-events')"><b>01</b> 审计事件</button>
      <button type="button" @click="scrollTo('audit-lifecycle')"><b>02</b> 生命周期</button>
      <button type="button" @click="scrollTo('audit-integrity')"><b>03</b> 完整性验证</button>
      <button type="button" @click="scrollTo('audit-merkle')"><b>04</b> Merkle Proof</button>
    </nav>

    <main class="audit-flow">
      <section id="audit-events" class="flow-section">
        <AuditEventExplorer
          :events="visibleEvents"
          :raw-count="rawEvents.length"
          :total="eventTotal"
          :offset="eventOffset"
          :limit="eventLimit"
          :selected-seq="selectedSeq"
          :loading="eventsLoading"
          :error="eventsError"
          :stats="stats"
          :verification="verification"
          @query="onExplorerQuery"
          @page="onPage"
          @select="selectEvent"
          @refresh="loadEvents(eventOffset)"
        />

        <PrintDataTable
          title="审计事件"
          :meta="`当前窗口 ${rawEvents.length} 条 / 匹配 ${eventTotal} 条，按时间倒序。`"
          :columns="[
            { key: 'seq', label: 'Seq', width: '6%' },
            { key: 'time', label: 'Time', width: '10%' },
            { key: 'request', label: 'Request ID', width: '18%' },
            { key: 'tool', label: 'Tool', width: '9%' },
            { key: 'validation', label: 'Validation', width: '10%' },
            { key: 'decision', label: 'Decision', width: '9%' },
            { key: 'execution', label: 'Execution', width: '12%' },
            { key: 'reason', label: 'Reason', width: '26%' }
          ]"
          :rows="printAuditRows"
          :total="rawEvents.length"
          :max-rows="12"
        />
      </section>

      <section id="audit-lifecycle" class="flow-section">
        <AuditLifecycle
          :events="lifecycleEvents"
          :request-id="lifecycleRequestId"
          :loading="lifecycleLoading"
          :error="lifecycleError"
          :selected-seq="selectedSeq"
          @select="selectEvent"
        />
        <div v-if="selectedEvent" class="selection-bar">
          <span>当前选中 <b class="mono">#{{ selectedEvent.seq }}</b> · {{ selectedEvent.execution_status }}</span>
          <span class="mono request-preview">{{ selectedEvent.request_id || '无 request_id' }}</span>
          <div>
            <el-button size="small" @click="copySelectedRequest">复制 request_id</el-button>
            <el-button size="small" type="primary" link @click="detailVisible = true">查看原始事件</el-button>
          </div>
        </div>
      </section>

      <section id="audit-integrity" class="flow-section integrity-grid">
        <HashChainPanel
          :verification="verification"
          :loading="verificationLoading"
          :sealing="sealing"
          :error="verificationError"
          :verified-at="verifiedAt"
          @verify="runVerification"
          @seal="sealAndVerify"
        />
        <CheckpointPanel
          :checkpoints="checkpoints"
          :loading="checkpointsLoading"
          :error="checkpointsError"
          :selected-id="selectedCheckpointId"
          :signature-status="checkpointSignatureStatus"
          @select="onSelectCheckpoint"
          @refresh="loadCheckpoints(true, true)"
        />
      </section>

      <section id="audit-merkle" class="flow-section">
        <MerkleProofViewer
          :checkpoint="selectedCheckpoint"
          :events="checkpointEvents"
          :events-loading="checkpointEventsLoading"
          :events-error="checkpointEventsError"
          :selected-seq="selectedProofSeq"
          :proof="proof"
          :loading="proofLoading"
          :proof-error="proofError"
          @select-event="onSelectProofEvent"
          @verify="runProof"
        />
      </section>

      <div v-if="!selectedEvent" class="footer-hint">
        <span>选择一条审计事件后，可继续查看生命周期与原始字段。</span>
        <el-button size="small" link type="primary" @click="resetFilters">清除筛选</el-button>
      </div>
    </main>

    <AuditEventDetail
      :event="selectedEvent"
      :visible="detailVisible"
      @close="detailVisible = false"
    />
  </div>
</template>

<style scoped>
.audit-center {
  max-width: 1500px;
  margin: 0 auto;
  padding: 4px 0 30px;
}
.hero {
  display: flex;
  justify-content: space-between;
  gap: 20px;
  align-items: flex-end;
  flex-wrap: wrap;
  margin-bottom: 14px;
}
.hero-kicker {
  margin: 0 0 7px;
  color: var(--brand);
  font-size: 12px;
  letter-spacing: 0.2em;
  font-weight: 700;
}
h1 {
  margin: 0;
  font-size: clamp(27px, 3vw, 38px);
  letter-spacing: 0.01em;
  line-height: 1.05;
}
h1 span {
  color: #2c4469;
  font-size: 0.45em;
  font-weight: 500;
  margin-left: 7px;
  letter-spacing: 0.06em;
  vertical-align: middle;
}
.hero-sub {
  margin: 8px 0 0;
  color: var(--text-secondary);
  font-size: 14px;
}
.hero-tags {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
  margin-top: 10px;
}
.hero-tag {
  color: #324056;
  border: 1px solid rgba(130, 153, 197, 0.90);
  border-radius: 4px;
  padding: 3px 6px;
  font-size: 12px;
}
.hero-actions {
  display: flex;
  align-items: center;
  gap: 12px;
}
.connection {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--muted);
  font-size: 12px;
}
.connection b {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--muted);
}
.connection.online {
  color: #1f6f46;
}
.connection.online b {
  background: var(--allow);
  box-shadow: 0 8px 20px rgba(15, 23, 42, 0.10);
}
.connection.offline {
  color: #821414;
}
.connection.offline b {
  background: var(--deny);
}
.status-strip {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
  border: 1px solid var(--border);
  border-radius: 9px;
  background: rgba(229, 235, 245, 0.55);
  padding: 8px;
}
.strip-item {
  padding: 4px 9px;
  border-left: 1px solid rgba(130, 153, 197, 0.72);
  min-width: 0;
}
.strip-item:first-child {
  border-left: 0;
}
.strip-item > span {
  display: block;
  color: var(--muted);
  font-size: 12px;
}
.strip-item strong {
  display: block;
  color: var(--text-primary);
  font-size: 14px;
  margin-top: 3px;
  font-variant-numeric: tabular-nums;
}
.strip-item small {
  display: block;
  color: #343d4a;
  font-size: 12px;
  margin-top: 2px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.verification-state {
  font-size: 13px !important;
}
.tech-note {
  margin: 12px 0 0;
  border: 1px solid rgba(130, 153, 197, 0.72);
  border-radius: 7px;
  background: rgba(229, 235, 245, 0.55);
  padding: 8px 11px;
  color: var(--text-secondary);
  font-size: 12px;
  line-height: 1.65;
}
.tech-note summary {
  cursor: pointer;
  color: #2b4367;
  font-weight: 600;
}
.tech-note p {
  margin: 7px 0 0;
}
.workflow-nav {
  display: flex;
  gap: 4px;
  margin: 12px 0 14px;
  overflow-x: auto;
}
.workflow-nav button {
  flex: 1;
  min-width: 140px;
  border: 1px solid rgba(130, 153, 197, 0.80);
  background: rgba(230, 235, 245, 0.55);
  color: var(--text-secondary);
  border-radius: 6px;
  padding: 7px 9px;
  text-align: left;
  font-size: 12px;
  cursor: pointer;
}
.workflow-nav button:hover {
  border-color: rgba(125, 161, 224, 0.55);
  color: #113d8c;
}
.workflow-nav b {
  color: var(--brand);
  margin-right: 6px;
  font-size: 12px;
}
.audit-flow {
  display: grid;
  gap: 14px;
}
.flow-section {
  min-width: 0;
  scroll-margin-top: 82px;
}
.integrity-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 14px;
  align-items: start;
}
.selection-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  border: 1px solid var(--border);
  border-top: 0;
  border-radius: 0 0 9px 9px;
  background: rgba(228, 235, 246, 0.55);
  margin: -10px 10px 0;
  padding: 8px 12px 9px;
  color: var(--text-secondary);
  font-size: 12px;
}
.selection-bar b {
  color: #113d8c;
}
.request-preview {
  max-width: 340px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: #323f51;
  font-size: 12px;
}
.selection-bar > div {
  display: flex;
  gap: 4px;
  align-items: center;
}
.footer-hint {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  color: var(--muted);
  font-size: 12px;
  padding: 2px 4px;
}
@media (max-width: 1500px) {
  .integrity-grid {
    grid-template-columns: 1fr;
  }
}
@media (max-width: 1180px) {
  .integrity-grid {
    grid-template-columns: 1fr;
  }
}
@media (max-width: 880px) {
  .status-strip {
    grid-template-columns: 1fr 1fr;
  }
  .strip-item:nth-child(3) {
    border-left: 0;
  }
  .strip-item:nth-child(n + 3) {
    border-top: 1px solid rgba(130, 153, 197, 0.72);
    padding-top: 7px;
  }
}
@media (max-width: 760px) {
  .hero {
    align-items: flex-start;
  }
  .hero-actions {
    width: 100%;
    justify-content: space-between;
  }
  .status-strip {
    grid-template-columns: 1fr;
  }
  .strip-item {
    border-left: 0;
    border-top: 1px solid rgba(130, 153, 197, 0.72);
  }
  .strip-item:first-child {
    border-top: 0;
  }
  .workflow-nav button {
    min-width: 130px;
  }
  .selection-bar {
    margin-left: 0;
    margin-right: 0;
    border-radius: 0 0 8px 8px;
  }
}
</style>
