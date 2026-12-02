<script setup lang="ts">
import type { PreflightReport, PreflightStatus } from '@/utils/agent-lab'

defineProps<{
  report: PreflightReport | null
  loading: boolean
  error: string
  canRun: boolean
}>()

const emit = defineEmits<{ refresh: []; continue: [] }>()

const statusLabel: Record<PreflightStatus, string> = {
  READY: '就绪',
  WARNING: '有提示',
  BLOCKED: '阻塞'
}
</script>

<template>
  <div class="preflight">
    <div class="preflight-head">
      <div>
        <div class="section-kicker">03 / PREFLIGHT</div>
        <h3>执行预检</h3>
        <p>预检只读取后端状态并校验本地参数，不调用 DeepSeek，也不执行 Gateway 工具。</p>
      </div>
      <button type="button" class="ghost-button" :disabled="loading" @click="emit('refresh')">
        {{ loading ? '检查中…' : '重新预检' }}
      </button>
    </div>

    <div v-if="error" class="error-box">{{ error }}</div>
    <div v-if="loading && !report" class="loading-line">
      <span class="pulse" />
      正在查询后端能力与配置…
    </div>

    <template v-if="report">
      <div class="overall" :class="report.overall.toLowerCase()">
        <div>
          <span class="overall-label">PREFLIGHT</span>
          <strong>{{ statusLabel[report.overall] }}</strong>
        </div>
        <span class="overall-note">
          {{ report.overall === 'BLOCKED' ? '存在阻塞项，禁止提交实验。' : '未发现阻塞项；运行仍需用户主动确认。' }}
        </span>
      </div>

      <div class="check-list">
        <div v-for="item in report.checks" :key="item.id" class="check-row">
          <span class="check-dot" :class="item.status.toLowerCase()" />
          <div class="check-main">
            <div class="check-title">
              <b>{{ item.label }}</b>
              <span :class="['check-status', item.status.toLowerCase()]">{{ statusLabel[item.status] }}</span>
            </div>
            <p>{{ item.detail }}</p>
          </div>
        </div>
      </div>
    </template>

    <div class="preflight-actions">
      <button
        type="button"
        class="primary-button"
        :disabled="!canRun"
        @click="emit('continue')"
      >
        进入运行确认 →
      </button>
      <span class="action-note">真正的模型调用或 Gateway 执行只发生在下一步确认之后。</span>
    </div>
  </div>
</template>

<style scoped>
.preflight {
  display: grid;
  gap: 14px;
}
.preflight-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
}
.section-kicker {
  color: var(--brand);
  font-family: ui-monospace, Consolas, monospace;
  font-size: 10px;
  letter-spacing: 0.08em;
}
h3 {
  margin: 5px 0 4px;
  font-size: 18px;
}
p {
  margin: 0;
  color: var(--text-secondary);
  font-size: 12px;
  line-height: 1.65;
}
.ghost-button,
.primary-button {
  border-radius: 7px;
  font-size: 12px;
  cursor: pointer;
}
.ghost-button {
  padding: 8px 12px;
  border: 1px solid var(--border);
  background: #0d1725;
  color: var(--text-secondary);
}
.ghost-button:disabled,
.primary-button:disabled {
  cursor: not-allowed;
  opacity: 0.45;
}
.error-box {
  padding: 10px 12px;
  border: 1px solid rgba(239, 99, 99, 0.4);
  border-radius: 7px;
  background: rgba(239, 99, 99, 0.08);
  color: #ffaaaa;
  font-size: 12px;
}
.loading-line {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--text-secondary);
  font-size: 12px;
}
.pulse {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--brand);
  box-shadow: 0 0 0 0 rgba(76, 141, 255, 0.5);
  animation: pulse 1.4s infinite;
}
@keyframes pulse {
  70% { box-shadow: 0 0 0 7px rgba(76, 141, 255, 0); }
  100% { box-shadow: 0 0 0 0 rgba(76, 141, 255, 0); }
}
.overall {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 14px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: #0e1a29;
}
.overall.ready {
  border-color: rgba(53, 192, 125, 0.4);
  background: rgba(53, 192, 125, 0.07);
}
.overall.warning {
  border-color: rgba(224, 163, 58, 0.42);
  background: rgba(224, 163, 58, 0.07);
}
.overall.blocked {
  border-color: rgba(239, 99, 99, 0.45);
  background: rgba(239, 99, 99, 0.07);
}
.overall > div {
  display: flex;
  align-items: baseline;
  gap: 9px;
}
.overall-label {
  color: var(--muted);
  font-family: ui-monospace, Consolas, monospace;
  font-size: 10px;
}
.overall strong {
  font-size: 15px;
}
.overall-note {
  color: var(--text-secondary);
  font-size: 11px;
}
.check-list {
  border: 1px solid var(--border);
  border-radius: 8px;
  overflow: hidden;
}
.check-row {
  display: flex;
  gap: 10px;
  padding: 11px 13px;
  border-bottom: 1px solid rgba(34, 48, 74, 0.65);
}
.check-row:last-child {
  border-bottom: none;
}
.check-dot {
  width: 7px;
  height: 7px;
  margin-top: 6px;
  border-radius: 50%;
  flex: 0 0 auto;
  background: var(--muted);
}
.check-dot.ready { background: var(--allow); }
.check-dot.warning { background: var(--warn); }
.check-dot.blocked { background: var(--deny); }
.check-main {
  min-width: 0;
}
.check-title {
  display: flex;
  align-items: center;
  gap: 8px;
}
.check-title b {
  font-size: 12px;
}
.check-status {
  font-size: 10px;
  color: var(--muted);
}
.check-status.ready { color: var(--allow); }
.check-status.warning { color: var(--warn); }
.check-status.blocked { color: var(--deny); }
.check-main p {
  margin-top: 3px;
  font-size: 11px;
  color: var(--text-secondary);
}
.preflight-actions {
  display: flex;
  align-items: center;
  gap: 12px;
}
.primary-button {
  padding: 10px 16px;
  border: 1px solid rgba(76, 141, 255, 0.6);
  background: #2f6fed;
  color: #fff;
  font-weight: 600;
}
.action-note {
  color: var(--muted);
  font-size: 11px;
}
@media (max-width: 740px) {
  .preflight-head {
    flex-direction: column;
  }
  .overall {
    align-items: flex-start;
    flex-direction: column;
  }
  .preflight-actions {
    align-items: flex-start;
    flex-direction: column;
  }
}
</style>
