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
  background: rgba(228, 235, 245, 0.55);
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
  background: rgba(237, 241, 248, 0.06);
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
  background: rgba(238, 242, 249, 0.32);
}

.workflow-node:not(:disabled):hover {
  border-color: rgba(124, 166, 224, 0.48);
  background: rgba(234, 240, 248, 0.15);
}

.workflow-node:focus-visible {
  outline: 2px solid rgba(128, 170, 225, 0.75);
  outline-offset: 2px;
}

.workflow-node:disabled {
  cursor: not-allowed;
  opacity: 0.58;
}

.workflow-node.is-current {
  border-color: rgba(126, 167, 225, 0.55);
  background: linear-gradient(135deg, rgba(234, 240, 248, 0.34), rgba(230, 237, 246, 0.32));
  box-shadow: 0 8px 20px rgba(15, 23, 42, 0.10);
}

.workflow-node.is-completed .node-index,
.workflow-node.is-completed .node-state {
  border-color: rgba(124, 217, 172, 0.48);
  color: #1b7346;
  background: rgba(235, 248, 242, 0.11);
}

.workflow-node.is-failed .node-index,
.workflow-node.is-failed .node-state {
  border-color: rgba(224, 177, 122, 0.48);
  color: #7c510f;
  background: rgba(249, 243, 237, 0.11);
}

.workflow-node.is-locked .node-index,
.workflow-node.is-locked .node-state {
  color: #324153;
  border-color: rgba(148, 170, 198, 0.48);
}

.node-index {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: 30px;
  height: 30px;
  border: 1px solid rgba(130, 168, 220, 0.48);
  border-radius: 8px;
  color: #2a4466;
  font-family: ui-monospace, 'Cascadia Code', Consolas, monospace;
  font-size: 14px;
  font-weight: 700;
}

.is-current .node-index {
  color: #11488c;
  border-color: rgba(127, 171, 225, 0.65);
  background: rgba(236, 241, 248, 0.23);
}

.node-copy {
  display: grid;
  gap: 3px;
  min-width: 0;
}

.node-copy strong {
  color: var(--text-primary);
  font-size: 16px;
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.node-copy small {
  color: var(--muted);
  font-size: 14px;
  line-height: 1.35;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.is-current .node-copy small {
  color: #114488;
}

.node-state {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: 18px;
  height: 18px;
  margin-left: auto;
  border: 1px solid rgba(130, 168, 220, 0.48);
  border-radius: 50%;
  color: #314257;
  font-size: 12px;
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
    font-size: 13px;
  }

  .node-copy strong {
    font-size: 15px;
  }

  .node-copy small {
    font-size: 13px;
  }

  .node-state {
    display: none;
  }
}
</style>
