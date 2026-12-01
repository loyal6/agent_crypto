<script setup lang="ts">
import { computed } from 'vue'
import type { AuditCheckpoint, AuditEvent, MerkleProof } from '@/api/types'
import StatusTag from '@/components/common/StatusTag.vue'
import {
  checkpointLeafIndex,
  formatJson,
  proofResultView,
  shortHash,
  type ProofErrorView,
  type ProofOutcome
} from '@/utils/audit-center'

const props = defineProps<{
  checkpoint: AuditCheckpoint | null
  events: AuditEvent[]
  eventsLoading: boolean
  eventsError: string
  selectedSeq: number | null
  proof: MerkleProof | null
  loading: boolean
  proofError: ProofErrorView | null
}>()

const emit = defineEmits<{
  (event: 'select-event', seq: number): void
  (event: 'verify'): void
}>()

const selectedEvent = computed(
  () => props.events.find((event) => event.seq === props.selectedSeq) || null
)
const selectedValue = computed({
  get: () => props.selectedSeq ?? '',
  set: (value: number | '') => {
    if (value !== '') emit('select-event', value)
  }
})
const leafIndex = computed(() =>
  selectedEvent.value ? checkpointLeafIndex(props.checkpoint, selectedEvent.value.seq) : null
)
const resultView = computed(() => proofResultView(props.proof))
const outcome = computed<ProofOutcome>(() =>
  props.proofError ? props.proofError.outcome : resultView.value.outcome
)
const tone = computed(() => {
  if (outcome.value === 'verified') return 'ok'
  if (outcome.value === 'invalid' || outcome.value === 'signature-invalid' || outcome.value === 'error') return 'danger'
  if (outcome.value === 'not-found' || outcome.value === 'history-unavailable') return 'warn'
  return 'neutral'
})
const proofJson = computed(() => (props.proof ? formatJson(props.proof) : ''))
const rootMatches = computed(() =>
  props.proof && props.checkpoint ? props.proof.root === props.checkpoint.root : null
)
const title = computed(() => (props.proofError ? props.proofError.title : resultView.value.title))
const detail = computed(() => (props.proofError ? props.proofError.detail : resultView.value.detail))

function siblingDirection(position: string): string {
  if (position === 'L') return 'sibling 在左侧'
  if (position === 'R') return 'sibling 在右侧'
  return '方向未提供'
}
</script>

<template>
  <section class="merkle panel">
    <header class="panel-head">
      <div>
        <p class="eyebrow">04 · MERKLE PROOF</p>
        <h2>Merkle Proof 可视化</h2>
        <p class="panel-sub">
          选择签名检查点与其覆盖范围内的一条审计记录，通过后端包含证明验证它是否属于该 Merkle Tree。
          <code>leaf_index</code> 是检查点内相对索引，不等于全局 <code>seq</code>。
        </p>
      </div>
      <span v-if="proof" class="algorithm mono">{{ proof.algorithm }}</span>
    </header>

    <div v-if="!checkpoint" class="state-box">
      <span class="state-icon">04</span>
      <div>
        <strong>尚未选择签名检查点</strong>
        <p>先在“签名检查点”区域选择一个真实检查点。</p>
      </div>
    </div>

    <template v-else>
      <div class="merkle-grid">
        <aside class="selector">
          <div class="cp-summary">
            <span class="summary-label">SELECTED CHECKPOINT</span>
            <strong class="mono">{{ shortHash(checkpoint.checkpoint_id, 12, 8) }}</strong>
            <dl>
              <div><dt>Range</dt><dd class="mono">{{ checkpoint.start }}–{{ checkpoint.end }}</dd></div>
              <div><dt>Leaves</dt><dd class="mono">{{ checkpoint.count }}</dd></div>
              <div><dt>Root</dt><dd class="mono break">{{ shortHash(checkpoint.root, 12, 8) }}</dd></div>
            </dl>
          </div>

          <label class="select-label" for="merkle-event">检查点范围内的审计记录</label>
          <el-select
            id="merkle-event"
            v-model="selectedValue"
            size="small"
            class="event-select"
            :loading="eventsLoading"
            :disabled="eventsLoading || events.length === 0"
            placeholder="选择一条审计记录"
          >
            <el-option
              v-for="event in events"
              :key="event.seq"
              :value="event.seq"
              :label="`#${event.seq} · ${shortHash(event.request_id, 7, 5)} · ${event.tool} · ${event.execution_status}`"
            />
          </el-select>

          <el-alert v-if="eventsError" type="error" :closable="false" show-icon :title="eventsError" class="small-alert" />
          <p v-else-if="!eventsLoading && events.length === 0" class="selector-note">
            当前检查点范围内没有加载到审计事件；不会用其他记录替代。
          </p>

          <div v-if="selectedEvent" class="mapping">
            <div class="mapping-row">
              <span>entry_seq</span>
              <strong class="mono">{{ selectedEvent.seq }}</strong>
            </div>
            <div class="mapping-row">
              <span>checkpoint.start</span>
              <strong class="mono">{{ checkpoint.start }}</strong>
            </div>
            <div class="mapping-row formula">
              <span>leaf_index</span>
              <strong class="mono">{{ leafIndex ?? '—' }}</strong>
            </div>
            <code class="formula-text">leaf_index = entry_seq − start = {{ selectedEvent.seq }} − {{ checkpoint.start }}</code>
          </div>
          <div v-else class="selector-note">尚未选择审计事件，尚未调用 Merkle Proof API。</div>

          <el-button
            type="primary"
            size="small"
            class="verify-btn"
            :loading="loading"
            :disabled="!selectedEvent || leafIndex === null || eventsLoading"
            @click="emit('verify')"
          >
            验证 Merkle Proof
          </el-button>
          <p class="selector-note">
            本操作只读；不会创建检查点或修改审计记录。
          </p>
        </aside>

        <div class="proof-area">
          <div v-if="loading" class="proof-loading">
            <span class="spinner"></span>
            <span>请求真实 Merkle Proof…</span>
          </div>

          <div v-else-if="proofError" class="result-banner" :class="`tone-${tone}`">
            <div>
              <span class="result-kicker">BACKEND PROOF RESULT</span>
              <strong>{{ title }}</strong>
              <p>{{ detail }}</p>
            </div>
            <div class="error-meta mono">
              HTTP {{ proofError.status || '—' }} · {{ proofError.code }}
            </div>
          </div>

          <div v-else-if="proof" class="proof-result">
            <div class="result-banner" :class="`tone-${tone}`">
              <div>
                <span class="result-kicker">BACKEND PROOF RESULT</span>
                <strong>{{ title }}</strong>
                <p>{{ detail }}</p>
              </div>
              <div class="result-badges">
                <span class="result-badge" :class="proof.proof_verified ? 'tone-ok' : 'tone-danger'">
                  PROOF · {{ proof.proof_verified ? 'VERIFIED' : 'INVALID' }}
                </span>
                <span class="result-badge" :class="proof.signature_status === 'VERIFIED' ? 'tone-ok' : 'tone-danger'">
                  CHECKPOINT SIG · {{ proof.signature_status || '未提供' }}
                </span>
              </div>
            </div>

            <div class="proof-metrics">
              <div><span>Entry Seq</span><strong class="mono">{{ proof.entry_seq }}</strong></div>
              <div><span>Leaf Index</span><strong class="mono">{{ proof.leaf_index }}</strong></div>
              <div><span>Leaf Count</span><strong class="mono">{{ proof.leaf_count }}</strong></div>
              <div><span>Checkpoint</span><strong class="mono">{{ proof.start }}–{{ proof.end }}</strong></div>
            </div>

            <div class="proof-path">
              <div class="path-step leaf-step">
                <span class="step-index">LEAF</span>
                <div class="step-body">
                  <span class="step-label">Audit Event #{{ proof.entry_seq }}</span>
                  <code>{{ proof.leaf_hash }}</code>
                  <small>entry_hash <span class="mono">{{ shortHash(proof.entry_hash, 16, 10) }}</span></small>
                </div>
              </div>
              <div class="path-arrow">↓</div>
              <div class="siblings-step">
                <span class="step-index">SIBLINGS</span>
                <div class="siblings">
                  <div v-for="(sibling, index) in proof.siblings" :key="`${sibling.position}-${index}`" class="sibling">
                    <span class="position" :class="sibling.position === 'L' ? 'pos-l' : 'pos-r'">{{ sibling.position || '?' }}</span>
                    <span class="sibling-copy">
                      <code>{{ sibling.hash }}</code>
                      <small>{{ siblingDirection(sibling.position) }}</small>
                    </span>
                  </div>
                  <div v-if="proof.siblings.length === 0" class="sibling empty">无 sibling（单叶子检查点）</div>
                </div>
              </div>
              <div class="path-arrow">↓</div>
              <div class="path-step root-step">
                <span class="step-index">ROOT</span>
                <div class="step-body">
                  <span class="step-label">Checkpoint Merkle Root</span>
                  <code>{{ proof.root }}</code>
                  <small v-if="rootMatches === true" class="match ok-text">与检查点 root 一致</small>
                  <small v-else-if="rootMatches === false" class="match deny-text">与检查点 root 不一致</small>
                </div>
              </div>
              <div class="path-arrow">↓</div>
              <div class="path-step sig-step">
                <span class="step-index">SIGNATURE</span>
                <div class="step-body">
                  <span class="step-label">Checkpoint Signature Status</span>
                  <StatusTag :status="proof.signature_status" />
                  <small class="mono">{{ proof.sig_alg }} · key {{ shortHash(proof.key_id, 12, 8) }}</small>
                </div>
              </div>
            </div>

            <p class="proof-note">
              Reconstructed Root 未由 API 返回；页面不做前端密码学复算，直接展示后端 <code>proof_verified</code> 结果。
              该结果只证明当前记录属于指定检查点，不等同于整条日志完整或存储介质不可篡改。
            </p>

            <details class="raw-json">
              <summary>原始 Merkle Proof JSON（含 tree，默认折叠）</summary>
              <pre>{{ proofJson }}</pre>
            </details>
          </div>

          <div v-else class="proof-empty">
            <span class="proof-empty-code">PROOF</span>
            <div>
              <strong>尚未执行 Merkle Proof</strong>
              <p>选择检查点范围内的一条记录，然后点击“验证 Merkle Proof”。</p>
            </div>
          </div>
        </div>
      </div>
    </template>

    <details class="boundary">
      <summary>技术边界说明</summary>
      <p>
        哈希链用于检测审计记录之间的链接不一致；Merkle Proof 用于验证记录是否属于指定检查点；
        Ed25519 签名用于验证检查点签名。当前日志与锚点仍处于同一主机信任环境，不能据此宣称绝对不可篡改。
      </p>
    </details>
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
  gap: 14px;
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
  max-width: 820px;
}
.panel-sub code {
  color: #9fc2ff;
  font-size: 11px;
}
.algorithm {
  color: #9fc2ff;
  border: 1px solid rgba(76, 141, 255, 0.3);
  background: rgba(76, 141, 255, 0.08);
  border-radius: 5px;
  padding: 4px 7px;
  font-size: 9px;
}
.state-box {
  display: flex;
  align-items: center;
  gap: 14px;
  margin-top: 16px;
  padding: 20px;
  border: 1px dashed var(--border);
  border-radius: 8px;
  background: rgba(10, 17, 29, 0.45);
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
}
.merkle-grid {
  display: grid;
  grid-template-columns: 320px minmax(0, 1fr);
  gap: 14px;
  margin-top: 16px;
  align-items: start;
  min-width: 0;
}
.selector {
  border: 1px solid var(--border);
  border-radius: 9px;
  background: rgba(8, 14, 24, 0.48);
  padding: 13px;
  min-width: 0;
}
.summary-label {
  color: var(--muted);
  font-size: 9px;
  letter-spacing: 0.12em;
}
.cp-summary > strong {
  display: block;
  color: #c9dbff;
  font-size: 11px;
  margin: 5px 0 9px;
}
.cp-summary dl {
  margin: 0;
  display: grid;
  gap: 5px;
}
.cp-summary dl div {
  display: flex;
  justify-content: space-between;
  gap: 8px;
}
.cp-summary dt {
  color: var(--muted);
  font-size: 9.5px;
}
.cp-summary dd {
  margin: 0;
  color: #b5c9e7;
  font-size: 9.5px;
}
.break {
  overflow-wrap: anywhere;
  text-align: right;
}
.select-label {
  display: block;
  color: var(--text-secondary);
  font-size: 10px;
  margin: 14px 0 5px;
}
.event-select {
  width: 100%;
}
.small-alert {
  margin-top: 8px;
}
.selector-note {
  margin: 8px 0 0;
  color: #6f8099;
  font-size: 9.5px;
  line-height: 1.55;
}
.mapping {
  border: 1px solid rgba(34, 48, 74, 0.8);
  border-radius: 6px;
  margin-top: 10px;
  padding: 7px 8px;
  background: rgba(76, 141, 255, 0.04);
}
.mapping-row {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  color: var(--muted);
  font-size: 10px;
  padding: 2px 0;
}
.mapping-row strong {
  color: #c9dbff;
}
.mapping-row.formula {
  border-top: 1px dashed rgba(34, 48, 74, 0.8);
  margin-top: 4px;
  padding-top: 5px;
  color: #9fc2ff;
}
.formula-text {
  display: block;
  color: #7f98bd;
  font-size: 9px;
  margin-top: 4px;
}
.verify-btn {
  width: 100%;
  margin-top: 12px;
}
.proof-area {
  min-width: 0;
}
.proof-loading,
.proof-empty {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 210px;
  justify-content: center;
  border: 1px dashed var(--border);
  border-radius: 9px;
  color: var(--text-secondary);
  font-size: 11.5px;
  padding: 20px;
}
.proof-empty-code {
  color: #6f8db9;
  border: 1px solid var(--border);
  border-radius: 6px;
  padding: 7px 5px;
  font-size: 8.5px;
  letter-spacing: 0.08em;
}
.proof-empty strong {
  display: block;
  color: var(--text-primary);
  font-size: 12.5px;
}
.proof-empty p {
  margin: 4px 0 0;
  line-height: 1.5;
}
.spinner {
  width: 16px;
  height: 16px;
  border: 2px solid rgba(76, 141, 255, 0.25);
  border-top-color: var(--brand);
  border-radius: 50%;
  animation: spin 0.9s linear infinite;
}
@keyframes spin { to { transform: rotate(360deg); } }
.result-banner {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 13px;
  background: rgba(8, 14, 24, 0.5);
}
.result-banner.tone-ok { border-color: rgba(53, 192, 125, 0.45); background: rgba(53, 192, 125, 0.07); }
.result-banner.tone-danger { border-color: rgba(239, 99, 99, 0.45); background: rgba(239, 99, 99, 0.07); }
.result-banner.tone-warn { border-color: rgba(224, 163, 58, 0.45); background: rgba(224, 163, 58, 0.07); }
.result-kicker {
  color: var(--muted);
  font-size: 9px;
  letter-spacing: 0.14em;
}
.result-banner strong {
  display: block;
  margin: 4px 0;
  font-size: 15px;
  letter-spacing: 0.025em;
}
.tone-ok strong { color: #6fe0aa; }
.tone-danger strong { color: #ff9696; }
.tone-warn strong { color: #f3bd69; }
.result-banner p {
  margin: 0;
  color: var(--text-secondary);
  font-size: 10.5px;
  line-height: 1.55;
}
.result-badges {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 5px;
}
.result-badge {
  border: 1px solid transparent;
  border-radius: 4px;
  padding: 2px 6px;
  font-size: 9px;
  font-weight: 700;
  white-space: nowrap;
}
.error-meta {
  color: #ff9b9b;
  font-size: 9px;
  align-self: center;
}
.proof-metrics {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 7px;
  margin: 9px 0;
}
.proof-metrics > div {
  border: 1px solid rgba(34, 48, 74, 0.8);
  border-radius: 6px;
  padding: 7px 8px;
}
.proof-metrics span {
  display: block;
  color: var(--muted);
  font-size: 9px;
}
.proof-metrics strong {
  display: block;
  color: #c9dbff;
  font-size: 11px;
  margin-top: 2px;
}
.proof-path {
  border: 1px solid var(--border);
  border-radius: 8px;
  background: rgba(8, 14, 24, 0.45);
  padding: 11px;
}
.path-step {
  display: grid;
  grid-template-columns: 62px minmax(0, 1fr);
  gap: 8px;
  align-items: start;
}
.step-index {
  color: var(--muted);
  font-size: 8.5px;
  letter-spacing: 0.11em;
  padding-top: 2px;
}
.step-body {
  min-width: 0;
  border: 1px solid rgba(34, 48, 74, 0.8);
  border-radius: 6px;
  padding: 7px 8px;
  background: rgba(17, 26, 41, 0.64);
}
.leaf-step .step-body { border-color: rgba(76, 141, 255, 0.36); }
.root-step .step-body { border-color: rgba(53, 192, 125, 0.3); }
.sig-step .step-body { border-color: rgba(161, 137, 255, 0.3); }
.step-label {
  display: block;
  color: var(--text-secondary);
  font-size: 9.5px;
  margin-bottom: 4px;
}
.step-body code {
  display: block;
  color: #c9dbff;
  font-size: 9.5px;
  line-height: 1.45;
  overflow-wrap: anywhere;
}
.step-body small {
  display: block;
  color: #7588a5;
  font-size: 8.5px;
  margin-top: 4px;
}
.match.ok-text { color: #6fe0aa; }
.match.deny-text { color: #ff9696; }
.path-arrow {
  color: #42618f;
  font-size: 13px;
  line-height: 1;
  margin: 3px 0 3px 62px;
}
.siblings {
  display: grid;
  gap: 4px;
  margin-left: 0;
}
.siblings-step {
  display: grid;
  grid-template-columns: 62px minmax(0, 1fr);
  gap: 8px;
  align-items: start;
}
.sibling {
  display: flex;
  gap: 7px;
  align-items: flex-start;
  border: 1px solid rgba(34, 48, 74, 0.75);
  border-radius: 5px;
  padding: 5px 7px;
  background: rgba(17, 26, 41, 0.42);
}
.sibling.empty {
  color: var(--muted);
  font-size: 9.5px;
}
.position {
  flex: 0 0 auto;
  display: inline-grid;
  place-items: center;
  width: 18px;
  height: 18px;
  border-radius: 4px;
  font-size: 9px;
  font-weight: 700;
}
.pos-l { color: #8ab8ff; background: rgba(76, 141, 255, 0.14); border: 1px solid rgba(76, 141, 255, 0.35); }
.pos-r { color: #c7a6ff; background: rgba(161, 137, 255, 0.12); border: 1px solid rgba(161, 137, 255, 0.32); }
.sibling-copy {
  min-width: 0;
}
.sibling-copy code {
  display: block;
  color: #a9c0e2;
  font-size: 9px;
  overflow-wrap: anywhere;
}
.sibling-copy small {
  color: #6f8099;
  font-size: 8.5px;
}
.proof-note {
  margin: 9px 0 0;
  color: #6f8099;
  font-size: 9.5px;
  line-height: 1.55;
}
.proof-note code {
  color: #9fc2ff;
  font-size: 9px;
}
.raw-json {
  margin-top: 9px;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: rgba(8, 14, 24, 0.55);
}
.raw-json summary {
  padding: 8px 9px;
  color: var(--text-secondary);
  font-size: 10px;
  cursor: pointer;
}
.raw-json pre {
  margin: 0;
  padding: 9px;
  max-height: 260px;
  overflow: auto;
  border-top: 1px solid rgba(34, 48, 74, 0.65);
  color: #a9c0e2;
  font-size: 9px;
  line-height: 1.5;
}
.boundary {
  margin-top: 14px;
  border: 1px solid rgba(34, 48, 74, 0.8);
  border-radius: 7px;
  background: rgba(8, 14, 24, 0.35);
}
.boundary summary {
  padding: 8px 10px;
  color: var(--text-secondary);
  font-size: 10px;
  cursor: pointer;
}
.boundary p {
  margin: 0;
  padding: 0 10px 10px;
  color: #6f8099;
  font-size: 9.5px;
  line-height: 1.65;
}
@media (max-width: 1180px) {
  .merkle-grid {
    grid-template-columns: 1fr;
  }
  .selector {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 0 12px;
  }
  .cp-summary,
  .select-label,
  .event-select,
  .mapping,
  .verify-btn,
  .selector-note,
  .small-alert {
    grid-column: span 1;
  }
  .cp-summary {
    grid-row: span 4;
  }
}
@media (max-width: 760px) {
  .panel {
    padding: 14px;
  }
  .selector {
    display: block;
  }
  .proof-metrics {
    grid-template-columns: 1fr 1fr;
  }
  .path-step {
    grid-template-columns: 1fr;
  }
  .path-arrow {
    margin-left: 0;
  }
  .siblings {
    margin-left: 0;
  }
  .siblings-step {
    grid-template-columns: 1fr;
    gap: 3px;
  }
  .result-badges {
    align-items: flex-start;
  }
}
</style>
