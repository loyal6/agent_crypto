<script setup lang="ts">
import { computed } from 'vue'
import {
  buildAuthorizationSummary,
  type SummaryRuleInput
} from '@/utils/authorization'

const props = defineProps<{
  agentId: string
  ttlSeconds: number
  rules: SummaryRuleInput[]
}>()

const summary = computed(() =>
  buildAuthorizationSummary(props.agentId, props.ttlSeconds, props.rules)
)
</script>

<template>
  <div class="summary-box" data-testid="authorization-summary">
    <span class="summary-kicker">授权摘要 · 随表单实时更新</span>
    <p>{{ summary }}</p>
  </div>
</template>

<style scoped>
.summary-box {
  margin: 4px 0 14px;
  padding: 13px 15px;
  border-left: 2px solid rgba(74, 144, 241, 0.7);
  background: rgba(38, 84, 146, 0.1);
}
.summary-kicker {
  color: #7faeee;
  font-size: 12px;
  letter-spacing: 0.04em;
}
.summary-box p {
  margin: 5px 0 0;
  color: #dceaff;
  font-size: 14px;
  line-height: 1.7;
}
</style>
