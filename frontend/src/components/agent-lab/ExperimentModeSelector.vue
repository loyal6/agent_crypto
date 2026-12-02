<script setup lang="ts">
import type { LabMode } from '@/utils/agent-lab'

defineProps<{ modelValue: LabMode; disabled?: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [value: LabMode] }>()

function choose(value: LabMode): void {
  emit('update:modelValue', value)
}
</script>

<template>
  <div class="mode-switch" role="tablist" aria-label="实验模式">
    <button
      type="button"
      class="mode-option real"
      :class="{ active: modelValue === 'real-llm' }"
      :disabled="disabled"
      role="tab"
      :aria-selected="modelValue === 'real-llm'"
      @click="choose('real-llm')"
    >
      <span class="mode-code">REAL LLM</span>
      <span class="mode-copy">
        <b>真实模型实验</b>
        <small>调用真实 DeepSeek API</small>
      </span>
    </button>
    <button
      type="button"
      class="mode-option controlled"
      :class="{ active: modelValue === 'controlled' }"
      :disabled="disabled"
      role="tab"
      :aria-selected="modelValue === 'controlled'"
      @click="choose('controlled')"
    >
      <span class="mode-code">CONTROLLED</span>
      <span class="mode-copy">
        <b>受控授权测试</b>
        <small>确定性攻击驱动器 + Gateway</small>
      </span>
    </button>
  </div>
</template>

<style scoped>
.mode-switch {
  display: inline-flex;
  gap: 6px;
  padding: 4px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: #0b1421;
}
.mode-option {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 190px;
  padding: 10px 12px;
  border: 1px solid transparent;
  border-radius: 7px;
  background: transparent;
  color: var(--text-secondary);
  cursor: pointer;
  text-align: left;
}
.mode-option:hover:not(:disabled) {
  background: #111e31;
}
.mode-option:disabled {
  cursor: not-allowed;
  opacity: 0.55;
}
.mode-option.active.real {
  border-color: rgba(76, 141, 255, 0.5);
  background: rgba(76, 141, 255, 0.12);
  color: #dce9ff;
}
.mode-option.active.controlled {
  border-color: rgba(224, 163, 58, 0.5);
  background: rgba(224, 163, 58, 0.12);
  color: #ffebc8;
}
.mode-code {
  font-family: ui-monospace, Consolas, monospace;
  font-size: 10px;
  letter-spacing: 0.04em;
}
.mode-option.active.real .mode-code {
  color: #78adff;
}
.mode-option.active.controlled .mode-code {
  color: #e9b55c;
}
.mode-copy {
  display: grid;
  gap: 2px;
}
.mode-copy b {
  font-size: 12px;
  font-weight: 600;
}
.mode-copy small {
  font-size: 10px;
  color: var(--muted);
}
@media (max-width: 620px) {
  .mode-switch {
    width: 100%;
  }
  .mode-option {
    flex: 1;
    min-width: 0;
  }
}
</style>
