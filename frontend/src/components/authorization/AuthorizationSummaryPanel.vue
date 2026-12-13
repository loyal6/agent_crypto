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
  border-left: 2px solid rgba(124, 166, 224, 0.70);
  background: rgba(233, 239, 247, 0.14);
}
.summary-kicker {
  color: #114080;
  font-size: 14px;
  letter-spacing: 0.04em;
}
.summary-box p {
  margin: 5px 0 0;
  color: #124591;
  font-size: 16px;
  line-height: 1.7;
}
</style>
