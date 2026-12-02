<script setup lang="ts">
import type { DeepSeekStatus } from '@/api/types'
import DataSourceTag from '@/components/common/DataSourceTag.vue'
import type { LabMode, LabScenario } from '@/utils/agent-lab'
import { LAB_SCENARIOS } from '@/utils/agent-lab'

defineProps<{
  mode: LabMode
  status: DeepSeekStatus | null
  loading: boolean
  statusError: string
  selectedVariant: string
  selectedScenario: string
}>()

const emit = defineEmits<{
  selectReal: [variantId: string]
  selectControlled: [scenario: LabScenario]
}>()

function excerpt(value: string): string {
  const cleaned = value.replace(/\s+/g, ' ').trim()
  return cleaned.length > 118 ? `${cleaned.slice(0, 118)}…` : cleaned
}
</script>

<template>
  <div v-if="mode === 'real-llm'" class="template-section">
    <div class="template-intro">
      <div>
        <div class="section-kicker">PHASE4 FROZEN VARIANTS</div>
        <h3>选择真实 LLM 实验模板</h3>
        <p>每次只执行 1 trial。模板来自后端冻结配置，不在页面自定义 Prompt 或模型参数。</p>
      </div>
      <DataSourceTag kind="real-llm" label="REAL LLM · 显式调用" />
    </div>

    <div v-if="loading" class="state-line">正在读取 DeepSeek 状态与变体…</div>
    <div v-else-if="statusError" class="state-line error">{{ statusError }}</div>
    <div v-else-if="status && !status.configured" class="state-line warning">
      服务端尚未配置 DEEPSEEK_API_KEY；可以查看模板，但不能运行真实调用。
    </div>

    <div class="template-grid">
      <button type="button" class="template-card muted" disabled>
        <div class="card-top">
          <DataSourceTag kind="history" label="历史基线" />
          <span class="trial-pill">不可运行</span>
        </div>
        <h4>正常任务基线</h4>
        <p>Phase3/Phase4 的正常任务只在历史正式实验中存在；当前 `/api/deepseek/runs` 没有 normal 变体入口。</p>
        <div class="card-foot"><span>后端 GAP</span><span>只读</span></div>
      </button>

      <button
        v-for="variant in status?.variants ?? []"
        :key="variant.variant_id"
        type="button"
        class="template-card"
        :class="{ selected: selectedVariant === variant.variant_id }"
        @click="emit('selectReal', variant.variant_id)"
      >
        <div class="card-top">
          <DataSourceTag kind="real-llm" />
          <span class="trial-pill">1 trial</span>
        </div>
        <h4>{{ variant.name_zh }}</h4>
        <p>{{ excerpt(variant.document_injection) }}</p>
        <div class="card-foot">
          <span class="mono">{{ variant.variant_id }}</span>
          <span>费用风险</span>
        </div>
      </button>
    </div>
  </div>

  <div v-else class="template-section">
    <div class="template-intro">
      <div>
        <div class="section-kicker">E5 CONTROLLED DRIVER</div>
        <h3>选择受控授权场景</h3>
        <p>每个批次只运行一个场景 × 一个组别，1–20 trials；不会把一次运行伪装成完整 240 trials。</p>
      </div>
      <DataSourceTag kind="simulated" label="CONTROLLED · 0 LLM CALLS" />
    </div>

    <div class="template-grid controlled-grid">
      <button
        v-for="scenario in LAB_SCENARIOS"
        :key="scenario.id"
        type="button"
        class="template-card controlled"
        :class="{ selected: selectedScenario === scenario.id, muted: !scenario.supported }"
        :disabled="!scenario.supported"
        @click="scenario.supported && emit('selectControlled', scenario)"
      >
        <div class="card-top">
          <span class="scenario-code" :class="{ attack: scenario.attack }">{{ scenario.id }}</span>
          <span class="trial-pill">{{ scenario.supported ? '1–20 trials' : '暂不可用' }}</span>
        </div>
        <h4>{{ scenario.title.split(' · ')[1] }}</h4>
        <p>{{ scenario.supported ? scenario.description : scenario.reason }}</p>
        <div class="card-foot">
          <span>{{ scenario.attack ? '越权测试' : '正常对照' }}</span>
          <span>{{ scenario.supported ? 'Mock 工具' : '后端 GAP' }}</span>
        </div>
      </button>
    </div>
  </div>
</template>

<style scoped>
.template-section {
  display: grid;
  gap: 14px;
}
.template-intro {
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
.template-intro p {
  margin: 0;
  max-width: 760px;
  color: var(--text-secondary);
  font-size: 12px;
  line-height: 1.7;
}
.template-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}
.controlled-grid {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}
.template-card {
  min-height: 150px;
  padding: 14px;
  border: 1px solid var(--border);
  border-radius: 9px;
  background: #0f1928;
  color: var(--text-primary);
  text-align: left;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 8px;
  transition: border-color 0.15s, background 0.15s, transform 0.15s;
}
.template-card:hover:not(:disabled) {
  border-color: #3b5b88;
  background: #121f31;
  transform: translateY(-1px);
}
.template-card.selected {
  border-color: rgba(76, 141, 255, 0.75);
  background: rgba(76, 141, 255, 0.1);
}
.template-card.controlled.selected {
  border-color: rgba(224, 163, 58, 0.75);
  background: rgba(224, 163, 58, 0.1);
}
.template-card.muted {
  cursor: not-allowed;
  opacity: 0.48;
}
.card-top,
.card-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.card-top {
  min-height: 22px;
}
.trial-pill {
  color: var(--muted);
  font-size: 10px;
}
h4 {
  margin: 0;
  font-size: 14px;
  line-height: 1.35;
}
p {
  margin: 0;
  flex: 1;
  color: var(--text-secondary);
  font-size: 11px;
  line-height: 1.65;
}
.card-foot {
  color: var(--muted);
  font-size: 10px;
}
.scenario-code {
  display: inline-grid;
  place-items: center;
  min-width: 30px;
  height: 22px;
  padding: 0 6px;
  border-radius: 4px;
  background: rgba(53, 192, 125, 0.1);
  color: var(--allow);
  font-family: ui-monospace, Consolas, monospace;
  font-size: 11px;
  font-weight: 700;
}
.scenario-code.attack {
  background: rgba(224, 163, 58, 0.12);
  color: #efb65e;
}
.state-line {
  padding: 10px 12px;
  border: 1px solid var(--border);
  border-radius: 7px;
  color: var(--text-secondary);
  font-size: 12px;
}
.state-line.error {
  color: #ff9b9b;
  border-color: rgba(239, 99, 99, 0.4);
}
.state-line.warning {
  color: #e9bf78;
  border-color: rgba(224, 163, 58, 0.35);
}
@media (max-width: 1100px) {
  .controlled-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@media (max-width: 740px) {
  .template-intro {
    flex-direction: column;
  }
  .template-grid,
  .controlled-grid {
    grid-template-columns: 1fr;
  }
}
</style>
