<script setup lang="ts">
import { computed } from 'vue'
import type { AuditVerifyResult } from '@/api/types'
import { verificationView, type AuditTone } from '@/utils/audit-center'
import StatusTag from '@/components/common/StatusTag.vue'

const props = defineProps<{
  verification: AuditVerifyResult | null
  loading: boolean
  sealing: boolean
  error: string
  verifiedAt: string
}>()

const emit = defineEmits<{ (event: 'verify'): void; (event: 'seal'): void }>()

const view = computed(() => verificationView(props.verification))
const tone = computed<AuditTone>(() => view.value.tone)
</script>

<template>
  <section class="chain panel">
    <header class="panel-head">
      <div>
        <p class="eyebrow">03A · INTEGRITY</p>
        <h2>Hash Chain 验证</h2>
        <p class="panel-sub">
          由后端检查审计日志、检查点与锚点覆盖。
        </p>
      </div>
      <div class="head-actions">
        <el-button size="small" :loading="sealing" :disabled="loading" @click="emit('seal')">
          封存当前批次
        </el-button>
        <el-button type="primary" size="small" :loading="loading" :disabled="sealing" @click="emit('verify')">
          运行完整性验证
        </el-button>
      </div>
    </header>

    <el-alert v-if="error" type="error" :closable="false" show-icon :title="error" class="chain-alert" />

    <div v-if="loading" class="verify-loading">
      <span class="spinner"></span>
      <span>后端正在验证持久化审计日志…</span>
    </div>

    <div v-else-if="!verification" class="empty-state">
      <span class="empty-code">HASH</span>
      <div>
        <strong>尚未执行完整性验证</strong>
        <p>点击按钮发起只读验证。</p>
      </div>
    </div>

    <template v-else>
      <div class="result-banner" :class="`tone-${tone}`">
        <div class="result-copy">
          <span class="result-kicker">BACKEND VERIFY RESULT</span>
          <strong>{{ view.title }}</strong>
          <p>{{ view.detail }}</p>
        </div>
        <div class="result-side">
          <StatusTag :status="verification.status" />
          <span class="verified-at">验证时间 {{ verifiedAt || '未记录' }}</span>
        </div>
      </div>

      <div class="metrics">
        <div class="metric">
          <span>Validation Scope</span>
          <strong class="mono">{{ verification.covered_end }} / {{ verification.total }}</strong>
          <small>covered_end / total</small>
        </div>
        <div class="metric">
          <span>Problem Index</span>
          <strong class="mono">{{ verification.index ?? '—' }}</strong>
          <small>后端返回的异常/边界 seq</small>
        </div>
        <div class="metric">
          <span>Checkpoint</span>
          <strong class="mono small-id">{{ verification.checkpoint_id || '—' }}</strong>
          <small>本次验证关联的检查点（若有）</small>
        </div>
        <div class="metric">
          <span>Raw Status</span>
          <strong class="mono">{{ verification.status }}</strong>
          <small>ok={{ verification.ok }}</small>
        </div>
      </div>

      <div v-if="verification.status === 'UNANCHORED'" class="boundary-callout">
        <b>覆盖边界：</b>
        seq {{ verification.covered_end }} 及其后的记录尚未进入已签名检查点；覆盖不完整不代表链被篡改。
        <el-button
          size="small"
          type="warning"
          plain
          :loading="sealing"
          @click="emit('seal')"
        >
          封存剩余 {{ Math.max(0, verification.total - verification.covered_end) }} 条
        </el-button>
      </div>
      <div class="reason-line">
        <span>后端原因</span>
        <code>{{ verification.reason || '未提供' }}</code>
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
  min-width: 0;
}
.panel-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px;
  flex-wrap: wrap;
}
.head-actions {
  display: flex;
  gap: 8px;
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
.chain-alert {
  margin-top: 14px;
}
.verify-loading,
.empty-state {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-top: 16px;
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
  letter-spacing: 0.08em;
}
.spinner {
  width: 16px;
  height: 16px;
  border: 2px solid rgba(76, 141, 255, 0.25);
  border-top-color: var(--brand);
  border-radius: 50%;
  animation: spin 0.9s linear infinite;
  flex: 0 0 auto;
}
@keyframes spin { to { transform: rotate(360deg); } }
.result-banner {
  display: flex;
  justify-content: space-between;
  gap: 14px;
  flex-wrap: wrap;
  border: 1px solid var(--border);
  border-radius: 9px;
  padding: 14px;
  margin-top: 16px;
  background: rgba(10, 17, 29, 0.62);
}
.result-banner.tone-ok { border-color: rgba(53, 192, 125, 0.45); background: rgba(53, 192, 125, 0.07); }
.result-banner.tone-danger { border-color: rgba(239, 99, 99, 0.45); background: rgba(239, 99, 99, 0.07); }
.result-banner.tone-warn { border-color: rgba(224, 163, 58, 0.45); background: rgba(224, 163, 58, 0.07); }
.result-kicker {
  font-size: 9px;
  letter-spacing: 0.15em;
  color: var(--muted);
}
.result-copy strong {
  display: block;
  margin: 4px 0;
  font-size: 15px;
  letter-spacing: 0.025em;
}
.tone-ok .result-copy strong { color: #6fe0aa; }
.tone-danger .result-copy strong { color: #ff9696; }
.tone-warn .result-copy strong { color: #f3bd69; }
.result-copy p {
  margin: 0;
  color: var(--text-secondary);
  font-size: 11px;
  line-height: 1.55;
  max-width: 570px;
}
.result-side {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 6px;
}
.verified-at {
  color: var(--muted);
  font-size: 9.5px;
}
.metrics {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
  margin-top: 12px;
}
.metric {
  border: 1px solid rgba(34, 48, 74, 0.8);
  border-radius: 7px;
  padding: 8px 10px;
  min-width: 0;
}
.metric span {
  display: block;
  color: var(--muted);
  font-size: 9.5px;
  margin-bottom: 4px;
}
.metric strong {
  display: block;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}
.metric .small-id {
  font-size: 9.5px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.metric small {
  display: block;
  color: #6d7f99;
  font-size: 9px;
  margin-top: 3px;
}
.boundary-callout {
  margin-top: 10px;
  border-left: 2px solid var(--warn);
  background: rgba(224, 163, 58, 0.07);
  color: #cbb184;
  padding: 8px 10px;
  font-size: 10.5px;
  line-height: 1.6;
}
.boundary-callout code {
  font-size: 9.5px;
}
.boundary-callout :deep(.el-button) {
  margin-left: 8px;
  vertical-align: middle;
}
.reason-line {
  display: grid;
  grid-template-columns: 72px minmax(0, 1fr);
  gap: 8px;
  margin-top: 10px;
  color: var(--muted);
  font-size: 10px;
}
.reason-line code {
  color: #b6c8e3;
  overflow-wrap: anywhere;
}
.chain-note {
  margin: 9px 0 0;
  color: #6f8099;
  font-size: 9.5px;
  line-height: 1.55;
}
@media (max-width: 1180px) {
  .metrics {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@media (max-width: 760px) {
  .panel {
    padding: 14px;
  }
  .metrics {
    grid-template-columns: 1fr 1fr;
  }
  .result-side {
    align-items: flex-start;
  }
}
</style>
