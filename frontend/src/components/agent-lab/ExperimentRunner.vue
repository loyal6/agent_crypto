<script setup lang="ts">
import type { LabMode, RunStatus } from '@/utils/agent-lab'
import { runStatusLabel } from '@/utils/agent-lab'

defineProps<{
  mode: LabMode
  status: RunStatus
  error: string
  elapsed: number
  canRun: boolean
  title: string
  lines: string[]
}>()

const emit = defineEmits<{ run: []; back: []; history: [] }>()

function elapsedLabel(seconds: number): string {
  if (seconds < 60) return `${seconds}s`
  return `${Math.floor(seconds / 60)}m ${seconds % 60}s`
}
</script>

<template>
  <div class="runner">
    <div class="section-head">
      <div>
        <div class="section-kicker">04 / RUN</div>
        <h3>运行实验</h3>
        <p>提交前必须二次确认；提交中不会自动重试，也不会生成虚假进度。</p>
      </div>
      <span class="status-chip" :class="status.toLowerCase()">{{ runStatusLabel(status) }}</span>
    </div>

    <div class="confirm-card" :class="mode === 'real-llm' ? 'real' : 'controlled'">
      <div class="confirm-title">{{ title }}</div>
      <ul>
        <li v-for="line in lines" :key="line">{{ line }}</li>
      </ul>
    </div>

    <div v-if="status === 'SUBMITTING' || status === 'RUNNING'" class="running-box">
      <div class="running-head">
        <span class="pulse" />
        <b>{{ status === 'SUBMITTING' ? '正在提交请求…' : '请求已发送，等待服务端同步返回…' }}</b>
        <span class="elapsed">{{ elapsedLabel(elapsed) }}</span>
      </div>
      <p>
        当前接口为同步执行，后端没有进度查询接口，因此不显示百分比。超时后不要重复提交，
        先检查服务端结果目录或历史运行。
      </p>
      <button type="button" class="ghost-button" disabled>运行中，按钮已锁定</button>
    </div>

    <div v-else-if="status === 'OUTCOME_UNKNOWN'" class="unknown-box">
      <b>结果未知，未自动重试。</b>
      <p>{{ error || '请求超时或连接中断。服务端可能已经执行，请先检查结果目录与历史记录。' }}</p>
      <div class="actions">
        <button type="button" class="ghost-button" @click="emit('history')">检查历史运行</button>
        <button type="button" class="ghost-button" @click="emit('back')">返回预检</button>
      </div>
    </div>

    <div v-else-if="status === 'FAILED'" class="failed-box">
      <b>运行失败。</b>
      <p>{{ error || '服务端返回失败，未自动重试。' }}</p>
      <div class="actions">
        <button type="button" class="ghost-button" @click="emit('back')">返回预检</button>
      </div>
    </div>

    <div v-else class="idle-box">
      <p class="idle-note">
        点击后会再次弹出确认框。取消确认不会发送任何运行请求。
      </p>
      <button type="button" class="run-button" :disabled="!canRun" @click="emit('run')">
        确认并运行实验
      </button>
      <span class="safe-note">不自动重试 · 不因刷新重复提交 · 不泄漏 API Key / Token</span>
    </div>
  </div>
</template>

<style scoped>
.runner {
  display: grid;
  gap: 14px;
}
.section-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px;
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
  line-height: 1.7;
}
.status-chip {
  padding: 4px 8px;
  border: 1px solid var(--border);
  border-radius: 4px;
  font-size: 10px;
  color: var(--muted);
}
.status-chip.running,
.status-chip.submitting {
  color: #8eb9ff;
  border-color: rgba(76, 141, 255, 0.4);
}
.status-chip.completed { color: var(--allow); border-color: rgba(53, 192, 125, 0.4); }
.status-chip.failed { color: var(--deny); border-color: rgba(239, 99, 99, 0.4); }
.status-chip.outcome_unknown { color: var(--warn); border-color: rgba(224, 163, 58, 0.4); }
.confirm-card {
  padding: 13px 15px;
  border: 1px solid var(--border);
  border-left: 3px solid var(--brand);
  border-radius: 8px;
  background: #0e1928;
}
.confirm-card.controlled {
  border-left-color: var(--warn);
}
.confirm-title {
  margin-bottom: 7px;
  font-size: 13px;
  font-weight: 600;
}
.confirm-card ul {
  margin: 0;
  padding-left: 16px;
  color: var(--text-secondary);
  font-size: 11px;
  line-height: 1.8;
}
.running-box,
.unknown-box,
.failed-box,
.idle-box {
  display: grid;
  gap: 10px;
  padding: 13px 15px;
  border: 1px solid var(--border);
  border-radius: 8px;
}
.running-box {
  border-color: rgba(76, 141, 255, 0.4);
  background: rgba(76, 141, 255, 0.06);
}
.unknown-box {
  border-color: rgba(224, 163, 58, 0.42);
  background: rgba(224, 163, 58, 0.06);
}
.failed-box {
  border-color: rgba(239, 99, 99, 0.42);
  background: rgba(239, 99, 99, 0.06);
}
.idle-box {
  background: #0d1725;
}
.running-head {
  display: flex;
  align-items: center;
  gap: 8px;
}
.running-head b {
  font-size: 12px;
}
.elapsed {
  margin-left: auto;
  color: var(--muted);
  font-size: 11px;
  font-family: ui-monospace, Consolas, monospace;
}
.pulse {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--brand);
  animation: pulse 1.4s infinite;
}
@keyframes pulse {
  70% { box-shadow: 0 0 0 8px rgba(76, 141, 255, 0); }
  100% { box-shadow: 0 0 0 0 rgba(76, 141, 255, 0); }
}
.actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}
.run-button {
  justify-self: start;
  padding: 10px 17px;
  border: 1px solid rgba(76, 141, 255, 0.65);
  border-radius: 7px;
  background: #2f6fed;
  color: #fff;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}
.run-button:disabled {
  cursor: not-allowed;
  opacity: 0.45;
}
.ghost-button {
  padding: 8px 12px;
  border: 1px solid var(--border);
  border-radius: 7px;
  background: #0e1928;
  color: var(--text-secondary);
  font-size: 12px;
  cursor: pointer;
}
.idle-note,
.safe-note {
  color: var(--muted);
  font-size: 11px;
}
</style>
