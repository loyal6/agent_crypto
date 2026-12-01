<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref } from 'vue'
import type { AuditEvent } from '@/api/types'
import StatusTag from '@/components/common/StatusTag.vue'
import {
  auditTime,
  clockTime,
  decisionLabel,
  decisionTone,
  eventIntegrity,
  type AuditExplorerQuery,
  type AuditTone,
  type AuditWindowStats
} from '@/utils/audit-center'
import type { AuditVerifyResult } from '@/api/types'

const props = defineProps<{
  events: AuditEvent[]
  rawCount: number
  total: number
  offset: number
  limit: number
  selectedSeq: number | null
  loading: boolean
  error: string
  stats: AuditWindowStats
  verification: AuditVerifyResult | null
}>()

const emit = defineEmits<{
  (event: 'query', value: AuditExplorerQuery): void
  (event: 'page', offset: number): void
  (event: 'select', value: AuditEvent): void
  (event: 'refresh'): void
}>()

const filters = reactive<AuditExplorerQuery>({
  requestId: '',
  tool: '',
  decision: '',
  status: '',
  seq: ''
})

const compact = ref(false)
let mediaQuery: MediaQueryList | null = null
function syncCompact(event?: MediaQueryListEvent): void {
  compact.value = event ? event.matches : !!mediaQuery?.matches
}
onMounted(() => {
  mediaQuery = window.matchMedia('(max-width: 1200px)')
  syncCompact()
  mediaQuery.addEventListener('change', syncCompact)
})
onUnmounted(() => {
  mediaQuery?.removeEventListener('change', syncCompact)
})

const toolOptions = computed(() => {
  const values = new Set(['read_file', 'send_email', 'delete_file'])
  for (const event of props.events) if (event.tool) values.add(event.tool)
  return [...values]
})

const range = computed(() => {
  if (props.rawCount === 0) return `0 / ${props.total}`
  return `${props.offset + 1}–${props.offset + props.rawCount} / ${props.total}`
})

const emptyText = computed(() => {
  if (props.loading) return '正在加载审计事件…'
  if (props.error) return '审计事件加载失败'
  if (props.total === 0) return '当前筛选条件下没有审计事件'
  if (props.rawCount > 0 && props.events.length === 0) return '当前页本地筛选没有匹配记录'
  return '尚无审计事件'
})

const filtered = computed(() => props.events.length !== props.rawCount)

function search(): void {
  emit('query', { ...filters })
}

function reset(): void {
  filters.requestId = ''
  filters.tool = ''
  filters.decision = ''
  filters.status = ''
  filters.seq = ''
  emit('query', { ...filters })
}

function toneClass(tone: AuditTone): string {
  return `tone-${tone}`
}

function rowClass({ row }: { row: AuditEvent }): string {
  return row.seq === props.selectedSeq ? 'is-selected' : ''
}
</script>

<template>
  <section class="explorer panel">
    <header class="panel-head">
      <div>
        <p class="eyebrow">01 · AUDIT EVENTS</p>
        <h2>审计事件</h2>
        <p class="panel-sub">
          查询后端真实持久化的审计记录。当前窗口：最近 {{ rawCount }} 条 / 匹配 {{ total }} 条，API 按时间倒序返回。
        </p>
      </div>
      <div class="head-meta">
        <span class="window-pill">窗口 {{ range }}</span>
        <span class="window-pill subtle">上限 {{ limit }} / 页</span>
        <el-button size="small" :loading="loading" @click="emit('refresh')">重新加载</el-button>
      </div>
    </header>

    <div class="stats-grid">
      <div class="stat">
        <span class="stat-label">本页事件</span>
        <strong>{{ rawCount }}</strong>
        <small>去重 request_id {{ stats.requestCount }}</small>
      </div>
      <div class="stat">
        <span class="stat-label">本页授权决策</span>
        <strong class="stat-split">
          <span class="ok-text">{{ stats.allowCount }} allow</span>
          <span class="deny-text">{{ stats.denyCount }} deny</span>
        </strong>
        <small>仅统计 decision 原始值</small>
      </div>
      <div class="stat">
        <span class="stat-label">本页事件时间</span>
        <strong class="stat-time">{{ clockTime(stats.earliest) }} — {{ clockTime(stats.latest) }}</strong>
        <small>{{ auditTime(stats.earliest).slice(0, 10) }} · 本地时区</small>
      </div>
      <div class="stat">
        <span class="stat-label">后端匹配总量</span>
        <strong>{{ total }}</strong>
        <small>受 request_id / tool / decision 服务端筛选影响</small>
      </div>
    </div>

    <div class="filter-bar">
      <el-input
        v-model="filters.requestId"
        class="filter-request"
        size="small"
        clearable
        placeholder="request_id（服务端精确匹配）"
        @keyup.enter="search"
      />
      <el-select v-model="filters.tool" size="small" clearable placeholder="Tool（服务端）">
        <el-option label="全部工具" value="" />
        <el-option v-for="tool in toolOptions" :key="tool" :label="tool" :value="tool" />
      </el-select>
      <el-select v-model="filters.decision" size="small" clearable placeholder="Decision（服务端）">
        <el-option label="全部决策" value="" />
        <el-option label="allow" value="allow" />
        <el-option label="deny" value="deny" />
        <el-option label="pending" value="pending" />
        <el-option label="result" value="result" />
      </el-select>
      <el-select v-model="filters.status" size="small" clearable placeholder="阶段（本页本地）">
        <el-option label="全部阶段" value="" />
        <el-option label="PENDING" value="PENDING" />
        <el-option label="ALLOWED" value="ALLOWED" />
        <el-option label="DENIED" value="DENIED" />
        <el-option label="EXECUTED" value="EXECUTED" />
        <el-option label="FAILED" value="FAILED" />
        <el-option label="OUTCOME_UNKNOWN" value="OUTCOME_UNKNOWN" />
      </el-select>
      <el-input
        v-model="filters.seq"
        class="filter-seq"
        size="small"
        clearable
        placeholder="seq（本页本地）"
        @keyup.enter="search"
      />
      <el-button type="primary" size="small" :loading="loading" @click="search">查询</el-button>
      <el-button size="small" @click="reset">清除</el-button>
    </div>

    <div class="scope-note">
      <span>服务端筛选：request_id / tool / decision。</span>
      <span>本地筛选：阶段 / seq，仅作用于当前已加载页。</span>
      <span v-if="filtered">本页本地筛选：{{ events.length }} / {{ rawCount }} 条。</span>
    </div>

    <el-alert v-if="error" type="error" :closable="false" show-icon :title="error" class="inline-alert" />

    <div class="table-wrap" :class="{ 'is-loading': loading }">
      <el-table
        :data="events"
        row-key="seq"
        :row-class-name="rowClass"
        :empty-text="emptyText"
        class="event-table"
        height="430"
        @row-click="emit('select', $event)"
      >
        <el-table-column prop="seq" label="Seq" width="70" />
        <el-table-column v-if="!compact" label="Time" width="96">
          <template #default="{ row }">{{ clockTime(row.requested_at) }}</template>
        </el-table-column>
        <el-table-column label="Request ID" width="156">
          <template #default="{ row }">
            <span class="mono request-id" :title="row.request_id">{{ row.request_id || '未提供' }}</span>
          </template>
        </el-table-column>
        <el-table-column v-if="!compact" prop="tool" label="Tool" width="112" />
        <el-table-column v-if="!compact" label="Validation" width="124">
          <template #default="{ row }"><StatusTag :status="row.validation_result" /></template>
        </el-table-column>
        <el-table-column label="Decision" width="104">
          <template #default="{ row }">
            <span class="decision-tag" :class="toneClass(decisionTone(row.decision))">
              {{ decisionLabel(row.decision) }}
            </span>
          </template>
        </el-table-column>
        <el-table-column label="Execution" width="134">
          <template #default="{ row }">
            <span class="mono execution">{{ row.execution_status || '未提供' }}</span>
          </template>
        </el-table-column>
        <el-table-column label="Integrity" width="102">
          <template #default="{ row }">
            <span
              class="integrity"
              :class="toneClass(eventIntegrity(row, verification).tone)"
              :title="verification ? '基于最近一次后端完整性验证' : '尚未执行完整性验证'"
            >
              {{ eventIntegrity(row, verification).label }}
            </span>
          </template>
        </el-table-column>
        <el-table-column label="" width="58">
          <template #default="{ row }">
            <el-button link type="primary" @click.stop="emit('select', row)">详情</el-button>
          </template>
        </el-table-column>
      </el-table>
      <div v-if="loading" class="table-loading">加载真实审计事件…</div>
    </div>

    <footer class="pager">
      <span class="pager-info">
        第 {{ stats.page }} / {{ stats.pageCount }} 页 · 每页最多 {{ limit }} 条
      </span>
      <div class="pager-actions">
        <el-button
          size="small"
          :disabled="loading || offset <= 0"
          @click="emit('page', Math.max(0, offset - limit))"
        >
          上一页
        </el-button>
        <el-button
          size="small"
          :disabled="loading || offset + limit >= total"
          @click="emit('page', offset + limit)"
        >
          下一页
        </el-button>
      </div>
    </footer>
  </section>
</template>

<style scoped>
.panel {
  border: 1px solid var(--border);
  border-radius: 12px;
  background: linear-gradient(180deg, rgba(17, 26, 41, 0.96), rgba(12, 20, 33, 0.96));
  padding: 20px;
}
.panel-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 16px;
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
  font-size: 22px;
  letter-spacing: 0.01em;
}
.panel-sub {
  margin: 7px 0 0;
  color: var(--text-secondary);
  font-size: 12px;
  line-height: 1.65;
  max-width: 760px;
}
.head-meta {
  display: flex;
  gap: 8px;
  align-items: center;
  flex-wrap: wrap;
}
.window-pill {
  border: 1px solid rgba(76, 141, 255, 0.28);
  background: rgba(76, 141, 255, 0.08);
  color: #b9d2ff;
  border-radius: 6px;
  padding: 5px 9px;
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}
.window-pill.subtle {
  border-color: var(--border);
  background: rgba(255, 255, 255, 0.02);
  color: var(--text-secondary);
}
.stats-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
  margin: 16px 0 12px;
}
.stat {
  border: 1px solid rgba(34, 48, 74, 0.78);
  background: rgba(10, 17, 29, 0.6);
  border-radius: 8px;
  padding: 10px 12px;
  min-width: 0;
}
.stat-label {
  display: block;
  color: var(--text-secondary);
  font-size: 11px;
  margin-bottom: 6px;
}
.stat strong {
  display: block;
  font-size: 18px;
  line-height: 1.2;
  font-variant-numeric: tabular-nums;
}
.stat small {
  display: block;
  margin-top: 5px;
  color: var(--muted);
  font-size: 10px;
  line-height: 1.4;
}
.stat-split {
  display: flex !important;
  gap: 10px;
  font-size: 14px !important;
}
.stat-time {
  font-size: 13px !important;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.ok-text {
  color: #67d9a1;
}
.deny-text {
  color: #ff8d8d;
}
.filter-bar {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  align-items: center;
}
.filter-request {
  width: min(320px, 100%);
}
.filter-seq {
  width: 140px;
}
.filter-bar :deep(.el-select) {
  width: 172px;
}
.scope-note {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 14px;
  margin: 8px 0 10px;
  color: var(--muted);
  font-size: 10.5px;
  line-height: 1.5;
}
.inline-alert {
  margin: 8px 0;
}
.table-wrap {
  position: relative;
  border: 1px solid var(--border);
  border-radius: 8px;
  overflow: hidden;
}
.table-wrap.is-loading {
  opacity: 0.82;
}
.table-loading {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  background: rgba(8, 14, 24, 0.52);
  color: #b9d2ff;
  font-size: 12px;
  pointer-events: none;
  backdrop-filter: blur(1px);
}
.event-table {
  width: 100%;
  font-size: 11.5px;
}
.event-table :deep(.el-table__row) {
  cursor: pointer;
}
.event-table :deep(.is-selected > td) {
  background: rgba(47, 111, 237, 0.18) !important;
}
.event-table :deep(.is-selected > td:first-child) {
  box-shadow: inset 2px 0 0 var(--brand);
}
.request-id {
  display: inline-block;
  max-width: 150px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  vertical-align: bottom;
  color: #c9dbff;
}
.execution {
  color: #b5c4db;
  font-size: 10.5px;
}
.decision-tag,
.integrity {
  display: inline-flex;
  align-items: center;
  border: 1px solid transparent;
  border-radius: 4px;
  padding: 1px 6px;
  font-size: 10.5px;
  font-weight: 600;
  line-height: 18px;
  white-space: nowrap;
}
.tone-ok {
  color: #68d9a2;
  background: rgba(53, 192, 125, 0.12);
  border-color: rgba(53, 192, 125, 0.3);
}
.tone-danger {
  color: #ff8c8c;
  background: rgba(239, 99, 99, 0.12);
  border-color: rgba(239, 99, 99, 0.3);
}
.tone-warn {
  color: #f0b45a;
  background: rgba(224, 163, 58, 0.11);
  border-color: rgba(224, 163, 58, 0.3);
}
.tone-neutral {
  color: #9aa9bf;
  background: rgba(147, 164, 191, 0.08);
  border-color: rgba(147, 164, 191, 0.22);
}
.tone-brand {
  color: #8ab8ff;
  background: rgba(76, 141, 255, 0.1);
  border-color: rgba(76, 141, 255, 0.3);
}
.pager {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  align-items: center;
  flex-wrap: wrap;
  margin-top: 10px;
}
.pager-info {
  color: var(--muted);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}
.pager-actions {
  display: flex;
  gap: 6px;
}
@media (max-width: 1180px) {
  .stats-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@media (max-width: 760px) {
  .panel {
    padding: 14px;
  }
  .stats-grid {
    grid-template-columns: 1fr;
  }
  .filter-bar :deep(.el-select),
  .filter-request {
    width: 100%;
  }
  .filter-seq {
    width: calc(50% - 4px);
  }
  .head-meta {
    width: 100%;
  }
  .stat-time {
    white-space: normal;
  }
}
</style>
