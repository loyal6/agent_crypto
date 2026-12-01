<script setup lang="ts">
import type { AuditEvent } from '@/api/types'
import { eventStageLabel } from '@/utils/aggregate'
import { auditTime, decisionLabel, decisionTone, shortHash, type AuditTone } from '@/utils/audit-center'

defineProps<{
  events: AuditEvent[]
  requestId: string | null
  loading: boolean
  error: string
  selectedSeq: number | null
}>()

const emit = defineEmits<{ (event: 'select', value: AuditEvent): void }>()

function nodeTone(event: AuditEvent): AuditTone {
  if (event.execution_status === 'EXECUTED') return 'ok'
  if (event.execution_status === 'DENIED' || event.decision === 'deny') return 'danger'
  if (event.execution_status === 'FAILED' || event.execution_status === 'OUTCOME_UNKNOWN') return 'warn'
  if (event.validation_result === 'ALLOWED' || event.decision === 'allow') return 'brand'
  return 'neutral'
}
</script>

<template>
  <section class="lifecycle panel">
    <header class="panel-head">
      <div>
        <p class="eyebrow">02 · LIFECYCLE</p>
        <h2>调用生命周期</h2>
        <p class="panel-sub">
          使用真实 <code>data.request_id</code> 关联同一次工具调用，按 seq 正序展示。缺失的中间事件不会被补造。
        </p>
      </div>
      <span v-if="requestId" class="request-chip mono" :title="requestId">{{ shortHash(requestId, 12, 8) }}</span>
    </header>

    <div v-if="!requestId" class="state-box">
      <span class="state-icon">02</span>
      <div>
        <strong>尚未选择工具调用</strong>
        <p>从上方审计事件中选择一条带 request_id 的记录，生命周期将在此展开。</p>
      </div>
    </div>

    <div v-else-if="loading" class="lifecycle-loading">
      <div v-for="index in 3" :key="index" class="node-skeleton"></div>
    </div>

    <el-alert v-else-if="error" type="error" :closable="false" show-icon :title="error" />

    <div v-else-if="events.length === 0" class="state-box warn">
      <span class="state-icon">?</span>
      <div>
        <strong>没有找到关联事件</strong>
        <p>API 未返回该 request_id 的审计记录；页面不会推测或补造生命周期。</p>
      </div>
    </div>

    <template v-else>
      <div class="lifecycle-meta">
        <span>{{ events.length }} 条真实事件</span>
        <span>seq {{ events[0]?.seq }} → {{ events[events.length - 1]?.seq }}</span>
        <span v-if="events.length === 1" class="single-warning">仅 1 条事件，未补造中间阶段</span>
      </div>

      <ol class="timeline" :style="{ '--nodes': events.length }">
        <li v-for="(event, index) in events" :key="event.seq" class="timeline-item">
          <button
            type="button"
            class="node"
            :class="[`tone-${nodeTone(event)}`, { selected: event.seq === selectedSeq }]"
            @click="emit('select', event)"
          >
            <span class="node-top">
              <span class="node-seq mono">#{{ event.seq }}</span>
              <span class="node-time mono">{{ auditTime(event.requested_at).slice(11) }}</span>
            </span>
            <strong class="node-title">{{ event.execution_status || 'UNKNOWN' }}</strong>
            <span class="node-label">{{ eventStageLabel(event) }}</span>
            <span class="node-foot">
              <span class="decision" :class="`tone-${decisionTone(event.decision)}`">{{ decisionLabel(event.decision) }}</span>
              <span class="tool mono">{{ event.tool }}</span>
            </span>
            <span v-if="event.reason" class="node-reason" :title="event.reason">{{ event.reason }}</span>
          </button>
          <span v-if="index < events.length - 1" class="connector" aria-hidden="true">
            <span class="connector-line"></span>
            <span class="connector-arrow">›</span>
          </span>
        </li>
      </ol>

      <div class="legend">
        <span><b class="dot brand"></b>ALLOWED = 授权决策通过</span>
        <span><b class="dot ok"></b>EXECUTED = 工具执行完成</span>
        <span><b class="dot danger"></b>DENIED = 拒绝结果</span>
        <span><b class="dot warn"></b>OUTCOME_UNKNOWN = 执行结果不确定</span>
      </div>
    </template>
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
  gap: 16px;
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
  font-size: 22px;
}
.panel-sub {
  margin: 7px 0 0;
  color: var(--text-secondary);
  font-size: 12px;
  line-height: 1.6;
}
.panel-sub code {
  color: #9fc2ff;
  font-size: 11px;
}
.request-chip {
  max-width: 260px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: #b9d2ff;
  border: 1px solid rgba(76, 141, 255, 0.3);
  background: rgba(76, 141, 255, 0.08);
  border-radius: 6px;
  padding: 5px 8px;
  font-size: 10.5px;
}
.state-box {
  display: flex;
  align-items: center;
  gap: 14px;
  margin-top: 18px;
  padding: 22px;
  border: 1px dashed var(--border);
  border-radius: 9px;
  background: rgba(10, 17, 29, 0.45);
}
.state-box.warn {
  border-color: rgba(224, 163, 58, 0.35);
}
.state-icon {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border-radius: 50%;
  border: 1px solid rgba(76, 141, 255, 0.34);
  color: #8ab8ff;
  font-size: 12px;
  flex: 0 0 auto;
}
.state-box strong {
  display: block;
  font-size: 13px;
}
.state-box p {
  margin: 5px 0 0;
  color: var(--text-secondary);
  font-size: 11.5px;
  line-height: 1.55;
}
.lifecycle-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 18px;
  margin: 14px 0 10px;
  color: var(--muted);
  font-size: 10.5px;
}
.single-warning {
  color: var(--warn);
}
.timeline {
  display: flex;
  align-items: stretch;
  gap: 0;
  list-style: none;
  margin: 0;
  padding: 4px 0 8px;
  overflow-x: auto;
}
.timeline-item {
  display: flex;
  align-items: center;
  min-width: 0;
}
.node {
  width: clamp(190px, 18vw, 260px);
  min-height: 166px;
  text-align: left;
  border: 1px solid var(--border);
  border-radius: 9px;
  background: #0d1727;
  color: var(--text-primary);
  padding: 12px;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 4px;
  position: relative;
  transition: border-color 0.15s, transform 0.15s, box-shadow 0.15s;
}
.node:hover {
  transform: translateY(-1px);
  border-color: rgba(76, 141, 255, 0.65);
}
.node.selected {
  box-shadow: 0 0 0 1px var(--brand), 0 8px 24px rgba(16, 63, 148, 0.2);
  border-color: var(--brand);
}
.node::before {
  content: '';
  position: absolute;
  left: 0;
  top: 12px;
  bottom: 12px;
  width: 2px;
  border-radius: 2px;
  background: var(--border);
}
.node.tone-ok::before { background: var(--allow); }
.node.tone-danger::before { background: var(--deny); }
.node.tone-warn::before { background: var(--warn); }
.node.tone-brand::before { background: var(--brand); }
.node-top {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  color: var(--muted);
  font-size: 10px;
}
.node-title {
  margin-top: 3px;
  font-size: 14px;
  letter-spacing: 0.03em;
}
.tone-ok .node-title { color: #6fe0aa; }
.tone-danger .node-title { color: #ff9696; }
.tone-warn .node-title { color: #f3bd69; }
.tone-brand .node-title { color: #8ab8ff; }
.node-label {
  color: var(--text-secondary);
  font-size: 10.5px;
}
.node-foot {
  display: flex;
  gap: 6px;
  align-items: center;
  flex-wrap: wrap;
  margin-top: 4px;
}
.decision {
  display: inline-flex;
  border: 1px solid transparent;
  border-radius: 4px;
  padding: 1px 5px;
  font-size: 9px;
  font-weight: 700;
}
.tone-ok { color: #68d9a2; background: rgba(53, 192, 125, 0.12); border-color: rgba(53, 192, 125, 0.3); }
.tone-danger { color: #ff8c8c; background: rgba(239, 99, 99, 0.12); border-color: rgba(239, 99, 99, 0.3); }
.tone-warn { color: #f0b45a; background: rgba(224, 163, 58, 0.11); border-color: rgba(224, 163, 58, 0.3); }
.tone-neutral { color: #9aa9bf; background: rgba(147, 164, 191, 0.08); border-color: rgba(147, 164, 191, 0.22); }
.tone-brand { color: #8ab8ff; background: rgba(76, 141, 255, 0.1); border-color: rgba(76, 141, 255, 0.3); }
.tool {
  color: var(--muted);
  font-size: 9.5px;
}
.node-reason {
  margin-top: auto;
  color: #7f91ad;
  font-size: 10px;
  line-height: 1.4;
  overflow: hidden;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}
.connector {
  display: flex;
  align-items: center;
  width: 38px;
  flex: 0 0 38px;
  color: #42618f;
}
.connector-line {
  height: 1px;
  flex: 1;
  background: linear-gradient(90deg, rgba(66, 97, 143, 0.25), rgba(76, 141, 255, 0.68));
}
.connector-arrow {
  font-size: 18px;
  line-height: 1;
  margin-left: -2px;
}
.legend {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 18px;
  border-top: 1px solid rgba(34, 48, 74, 0.7);
  padding-top: 10px;
  margin-top: 4px;
  color: var(--muted);
  font-size: 10px;
}
.legend span {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}
.dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  display: inline-block;
}
.dot.ok { background: var(--allow); }
.dot.danger { background: var(--deny); }
.dot.warn { background: var(--warn); }
.dot.brand { background: var(--brand); }
.lifecycle-loading {
  display: flex;
  gap: 38px;
  margin-top: 18px;
}
.node-skeleton {
  width: min(260px, 30vw);
  height: 166px;
  border-radius: 9px;
  background: linear-gradient(90deg, rgba(20, 32, 51, 0.8), rgba(34, 48, 74, 0.45), rgba(20, 32, 51, 0.8));
  background-size: 200% 100%;
  animation: shimmer 1.4s infinite;
}
@keyframes shimmer {
  to { background-position: -200% 0; }
}
@media (max-width: 900px) {
  .timeline {
    flex-direction: column;
    gap: 0;
    overflow: visible;
  }
  .timeline-item {
    flex-direction: column;
    align-items: stretch;
  }
  .node {
    width: 100%;
    min-height: auto;
  }
  .connector {
    width: 100%;
    height: 26px;
    flex: 0 0 26px;
    flex-direction: column;
    justify-content: center;
  }
  .connector-line {
    width: 1px;
    height: 14px;
    flex: none;
    background: linear-gradient(180deg, rgba(66, 97, 143, 0.25), rgba(76, 141, 255, 0.68));
  }
  .connector-arrow {
    transform: rotate(90deg);
    margin: -2px 0 0;
  }
  .lifecycle-loading {
    flex-direction: column;
  }
  .node-skeleton {
    width: 100%;
  }
}
@media (max-width: 760px) {
  .panel {
    padding: 14px;
  }
  .request-chip {
    max-width: 100%;
  }
}
</style>
