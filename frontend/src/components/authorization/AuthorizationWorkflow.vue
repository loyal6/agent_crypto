<script setup lang="ts">
import type { StepStatus, WorkflowStep, WorkflowStepView } from '@/utils/workflow'

defineProps<{
  steps: WorkflowStepView[]
  current: WorkflowStep
  summaries?: Partial<Record<WorkflowStep, string>>
}>()

defineEmits<{
  navigate: [step: WorkflowStep]
}>()

function stateLabel(status: StepStatus): string {
  if (status === 'completed') return '已完成'
  if (status === 'failed') return '未通过'
  if (status === 'active') return '当前'
  return '锁定'
}

function stateMark(status: StepStatus): string {
  if (status === 'completed') return '✓'
  if (status === 'failed') return '!'
  if (status === 'active') return '●'
  return '·'
}
</script>

<template>
  <nav class="workflow-nav" aria-label="授权流程">
    <button
      v-for="step in steps"
      :key="step.key"
      type="button"
      class="workflow-node"
      :class="[`is-${step.status}`, { 'is-current': current === step.key }]"
      :disabled="!step.navigable"
      :aria-current="current === step.key ? 'step' : undefined"
      @click="$emit('navigate', step.key)"
    >
      <span class="node-index">{{ step.index }}</span>
      <span class="node-copy">
        <strong>{{ step.label }}</strong>
        <small :title="summaries?.[step.key] || step.hint">{{ summaries?.[step.key] || step.hint }}</small>
      </span>
      <span class="node-state" :title="stateLabel(step.status)" aria-hidden="true">
        {{ stateMark(step.status) }}
      </span>
    </button>
  </nav>
</template>

<style scoped>
.workflow-nav {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
  margin: 0 0 22px;
  padding: 6px;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: rgba(7, 15, 27, 0.62);
}

.workflow-node {
  position: relative;
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  padding: 11px 12px;
  border: 1px solid transparent;
  border-radius: 8px;
  background: rgba(96, 138, 198, 0.045);
  color: var(--text-secondary);
  text-align: left;
  cursor: pointer;
  transition:
    background 0.18s ease,
    border-color 0.18s ease,
    transform 0.18s ease;
}

.workflow-node:not(:last-child)::after {
  content: '';
  position: absolute;
  top: 50%;
  right: -10px;
  width: 10px;
  height: 1px;
  background: rgba(120, 160, 218, 0.24);
}

.workflow-node:not(:disabled):hover {
  border-color: rgba(93, 151, 232, 0.32);
  background: rgba(50, 100, 175, 0.11);
}

.workflow-node:focus-visible {
  outline: 2px solid rgba(112, 174, 255, 0.75);
  outline-offset: 2px;
}

.workflow-node:disabled {
  cursor: not-allowed;
  opacity: 0.58;
}

.workflow-node.is-current {
  border-color: rgba(91, 159, 255, 0.55);
  background: linear-gradient(135deg, rgba(42, 99, 188, 0.25), rgba(23, 51, 88, 0.24));
  box-shadow: inset 0 0 0 1px rgba(91, 159, 255, 0.12);
}

.workflow-node.is-completed .node-index,
.workflow-node.is-completed .node-state {
  border-color: rgba(57, 196, 128, 0.45);
  color: #7ce0ad;
  background: rgba(57, 196, 128, 0.08);
}

.workflow-node.is-failed .node-index,
.workflow-node.is-failed .node-state {
  border-color: rgba(230, 155, 66, 0.45);
  color: #f0b45a;
  background: rgba(230, 155, 66, 0.08);
}

.workflow-node.is-locked .node-index,
.workflow-node.is-locked .node-state {
  color: #7890ad;
  border-color: rgba(117, 145, 181, 0.28);
}

.node-index {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: 30px;
  height: 30px;
  border: 1px solid rgba(126, 165, 219, 0.3);
  border-radius: 8px;
  color: #91add2;
  font-family: ui-monospace, 'Cascadia Code', Consolas, monospace;
  font-size: 12px;
  font-weight: 700;
}

.is-current .node-index {
  color: #b9d8ff;
  border-color: rgba(106, 172, 255, 0.65);
  background: rgba(54, 120, 214, 0.17);
}

.node-copy {
  display: grid;
  gap: 3px;
  min-width: 0;
}

.node-copy strong {
  color: var(--text-primary);
  font-size: 14px;
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.node-copy small {
  color: var(--muted);
  font-size: 12px;
  line-height: 1.35;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.is-current .node-copy small {
  color: #9ec8ff;
}

.node-state {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: 18px;
  height: 18px;
  margin-left: auto;
  border: 1px solid rgba(126, 165, 219, 0.24);
  border-radius: 50%;
  color: #7f97b6;
  font-size: 10px;
  line-height: 1;
}

@media (max-width: 980px) {
  .workflow-nav {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .workflow-node:not(:last-child)::after {
    display: none;
  }
}

@media (max-width: 560px) {
  .workflow-nav {
    gap: 7px;
    padding: 5px;
  }

  .workflow-node {
    gap: 7px;
    padding: 9px 8px;
  }

  .node-index {
    width: 26px;
    height: 26px;
    font-size: 11px;
  }

  .node-copy strong {
    font-size: 13px;
  }

  .node-copy small {
    font-size: 11px;
  }

  .node-state {
    display: none;
  }
}
</style>
