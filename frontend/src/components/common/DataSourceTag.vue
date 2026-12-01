<script setup lang="ts">
withDefaults(defineProps<{ kind: 'api' | 'history' | 'simulated' | 'real-llm' | 'not-verified'; label?: string }>(), {
  label: ''
})

const labels: Record<string, string> = {
  api: 'API 实时',
  history: '历史归档',
  simulated: '受控模拟',
  'real-llm': '真实 LLM',
  'not-verified': 'NOT LIVE-VERIFIED'
}
</script>

<template>
  <span class="source-tag" :class="`source-${kind}`">{{ label || labels[kind] }}</span>
</template>

<style scoped>
.source-tag {
  display: inline-flex;
  align-items: center;
  height: 20px;
  padding: 0 7px;
  border-radius: 4px;
  font-size: 11px;
  line-height: 1;
  white-space: nowrap;
  border: 1px solid transparent;
}
.source-api {
  color: #7db3ff;
  border-color: rgba(47, 111, 237, 0.45);
  background: rgba(47, 111, 237, 0.12);
}
.source-history {
  color: #a7b4c9;
  border-color: rgba(139, 154, 178, 0.35);
  background: rgba(139, 154, 178, 0.1);
}
.source-simulated {
  color: #f0b45a;
  border-color: rgba(201, 138, 18, 0.4);
  background: rgba(201, 138, 18, 0.12);
}
.source-real-llm {
  color: #63d39a;
  border-color: rgba(31, 157, 85, 0.4);
  background: rgba(31, 157, 85, 0.12);
}
.source-not-verified {
  color: #e3c04f;
  border-color: rgba(227, 192, 79, 0.4);
  background: rgba(227, 192, 79, 0.12);
}
</style>
