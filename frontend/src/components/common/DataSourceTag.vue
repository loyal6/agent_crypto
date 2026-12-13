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
  font-size: 13px;
  line-height: 1;
  white-space: nowrap;
  border: 1px solid transparent;
}
.source-api {
  color: #104083;
  border-color: rgba(121, 156, 224, 0.48);
  background: rgba(236, 240, 248, 0.16);
}
.source-history {
  color: #37455a;
  border-color: rgba(158, 170, 190, 0.48);
  background: rgba(241, 242, 245, 0.14);
}
.source-simulated {
  color: #7c510f;
  border-color: rgba(222, 186, 116, 0.48);
  background: rgba(248, 243, 234, 0.16);
}
.source-real-llm {
  color: #1e6a43;
  border-color: rgba(113, 222, 160, 0.48);
  background: rgba(233, 247, 239, 0.16);
}
.source-not-verified {
  color: #755e13;
  border-color: rgba(224, 200, 123, 0.48);
  background: rgba(249, 246, 237, 0.16);
}
</style>
