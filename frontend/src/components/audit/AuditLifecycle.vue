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
          按 <code>data.request_id</code> 关联同一次工具调用，按 seq 正序展示。
        </p>
      </div>
      <span v-if="requestId" class="request-chip mono" :title="requestId">{{ shortHash(requestId, 12, 8) }}</span>
    </header>

    <div v-if="!requestId" class="state-box">
      <span class="state-icon">02</span>
      <div>
        <strong>尚未选择工具调用</strong>
        <p>从上方审计事件中选择一条带 request_id 的记录。</p>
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
        <p>该 request_id 没有关联审计记录。</p>
      </div>
    </div>

    <template v-else>
      <div class="lifecycle-meta">
        <span>{{ events.length }} 条真实事件</span>
        <span>seq {{ events[0]?.seq }} → {{ events[events.length - 1]?.seq }}</span>
        <span v-if="events.length === 1" class="single-warning">仅 1 条事件</span>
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
  background: linear-gradient(180deg, rgba(230, 235, 245, 0.55), rgba(228, 235, 245, 0.55));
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
  font-size: 13px;
  letter-spacing: 0.18em;
  font-weight: 700;
}
h2 {
  margin: 0;
  font-size: 25px;
}
.panel-sub {
  margin: 7px 0 0;
  color: var(--text-secondary);
  font-size: 14px;
  line-height: 1.6;
}
.panel-sub code {
  color: #113c88;
  font-size: 13px;
}
.request-chip {
  max-width: 260px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: #113d8c;
  border: 1px solid rgba(125, 161, 224, 0.48);
  background: rgba(238, 242, 249, 0.11);
  border-radius: 6px;
  padding: 5px 8px;
  font-size: 12px;
}
.state-box {
  display: flex;
  align-items: center;
  gap: 14px;
  margin-top: 18px;
  padding: 22px;
  border: 1px dashed var(--border);
  border-radius: 9px;
  background: rgba(228, 234, 246, 0.55);
}
.state-box.warn {
  border-color: rgba(224, 186, 121, 0.48);
}
.state-icon {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border-radius: 50%;
  border: 1px solid rgba(125, 161, 224, 0.48);
  color: #103e85;
  font-size: 14px;
  flex: 0 0 auto;
}
.state-box strong {
  display: block;
  font-size: 15px;
}
.state-box p {
  margin: 5px 0 0;
  color: var(--text-secondary);
  font-size: 13px;
  line-height: 1.55;
}
.lifecycle-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 18px;
  margin: 14px 0 10px;
  color: var(--muted);
  font-size: 12px;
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
  background: #e4ebf6;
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
  border-color: rgba(125, 161, 224, 0.65);
}
.node.selected {
  box-shadow: 0 8px 20px rgba(15, 23, 42, 0.10);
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
  font-size: 12px;
}
.node-title {
  margin-top: 3px;
  font-size: 16px;
  letter-spacing: 0.03em;
}
.tone-ok .node-title { color: #197348; }
.tone-danger .node-title { color: #871111; }
.tone-warn .node-title { color: #7f5310; }
.tone-brand .node-title { color: #103e85; }
.node-label {
  color: var(--text-secondary);
  font-size: 12px;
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
  font-size: 12px;
  font-weight: 700;
}
.tone-ok { color: #1c6e46; background: rgba(235, 248, 242, 0.16); border-color: rgba(122, 218, 172, 0.48); }
.tone-danger { color: #851010; background: rgba(249, 238, 238, 0.16); border-color: rgba(225, 125, 125, 0.48); }
.tone-warn { color: #7c510f; background: rgba(248, 244, 236, 0.15); border-color: rgba(224, 186, 121, 0.48); }
.tone-neutral { color: #374457; background: rgba(241, 243, 246, 0.11); border-color: rgba(155, 170, 195, 0.48); }
.tone-brand { color: #103e85; background: rgba(238, 242, 249, 0.14); border-color: rgba(125, 161, 224, 0.48); }
.tool {
  color: var(--muted);
  font-size: 12px;
}
.node-reason {
  margin-top: auto;
  color: #354052;
  font-size: 12px;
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
  color: #263852;
}
.connector-line {
  height: 1px;
  flex: 1;
  background: linear-gradient(90deg, rgba(235, 240, 246, 0.34), rgba(238, 242, 249, 0.55));
}
.connector-arrow {
  font-size: 21px;
  line-height: 1;
  margin-left: -2px;
}
.legend {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 18px;
  border-top: 1px solid rgba(130, 153, 197, 0.70);
  padding-top: 10px;
  margin-top: 4px;
  color: var(--muted);
  font-size: 12px;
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
  background: linear-gradient(90deg, rgba(230, 236, 245, 0.55), rgba(232, 236, 244, 0.55), rgba(230, 236, 245, 0.55));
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
    background: linear-gradient(180deg, rgba(235, 240, 246, 0.34), rgba(238, 242, 249, 0.55));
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
