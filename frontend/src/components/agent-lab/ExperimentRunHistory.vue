<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import type { ExperimentDetail, ExperimentSummary } from '@/api/types'
import { fetchExperimentDetail, fetchExperiments } from '@/api/experiments'
import DataSourceTag from '@/components/common/DataSourceTag.vue'
import { formatUtc } from '@/utils/experiment-analysis'
import { sanitizeLabPayload, type LabMode } from '@/utils/agent-lab'

const props = defineProps<{ open: boolean; mode: LabMode }>()
const emit = defineEmits<{ 'update:open': [value: boolean] }>()

const loading = ref(false)
const error = ref('')
const experiments = ref<ExperimentSummary[]>([])
const selected = ref<ExperimentDetail | null>(null)
const detailLoading = ref(false)
const detailError = ref('')
const showEmpty = ref(false)

function isEmptyBatch(item: ExperimentSummary): boolean {
  return item.kind === 'controlled_simulation_api' && item.completed_trials === 0
}

const visibleItems = computed(() => experiments.value.filter((item) => !isEmptyBatch(item)))
const emptyItems = computed(() => experiments.value.filter((item) => isEmptyBatch(item)))
const listItems = computed(() =>
  showEmpty.value ? [...visibleItems.value, ...emptyItems.value] : visibleItems.value
)

const kinds = computed(() =>
  props.mode === 'real-llm'
    ? ['real_llm']
    : ['controlled_simulation', 'controlled_simulation_api']
)

const metadataJson = computed(() =>
  JSON.stringify(sanitizeLabPayload(selected.value?.metadata ?? {}), null, 2)
)

const kindLabel: Record<string, string> = {
  real_llm: '真实 LLM',
  controlled_simulation: '受控 E5 正式归档',
  controlled_simulation_api: '受控 API 批次',
  local_regression: '本地回归'
}

function trialLabel(item: ExperimentSummary): string {
  if (item.completed_trials === null) return '未提供'
  if (item.kind === 'controlled_simulation_api' && item.completed_trials === 0) {
    return '索引未统计'
  }
  return String(item.completed_trials)
}

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  selected.value = null
  detailError.value = ''
  showEmpty.value = false
  try {
    const groups = await Promise.all(kinds.value.map((kind) => fetchExperiments(kind)))
    const merged = groups.flatMap((group) => group.experiments)
    experiments.value = merged.sort((a, b) =>
      String(b.created_utc ?? '').localeCompare(String(a.created_utc ?? ''))
    )
  } catch (err) {
    error.value = err instanceof Error ? err.message : '历史实验读取失败'
  } finally {
    loading.value = false
  }
}

async function openDetail(item: ExperimentSummary): Promise<void> {
  detailLoading.value = true
  detailError.value = ''
  selected.value = null
  try {
    selected.value = await fetchExperimentDetail(item.experiment_id)
  } catch (err) {
    detailError.value = err instanceof Error ? err.message : '实验详情读取失败'
  } finally {
    detailLoading.value = false
  }
}

function copyId(value: string): void {
  navigator.clipboard
    .writeText(value)
    .then(() => ElMessage.success('已复制实验 ID'))
    .catch(() => ElMessage.warning('复制失败，请手动选择'))
}

watch(
  () => props.open,
  (open) => {
    if (open) void load()
  }
)
watch(
  () => props.mode,
  () => {
    if (props.open) void load()
  }
)
</script>

<template>
  <el-drawer
    :model-value="open"
    :with-header="false"
    size="min(980px, 94vw)"
    class="history-drawer"
    @update:model-value="emit('update:open', $event)"
  >
    <div class="history-panel">
      <div class="history-head">
        <div>
          <div class="section-kicker">RUN HISTORY</div>
          <h3>历史运行记录</h3>
          <p>后端只读实验索引。</p>
        </div>
        <button type="button" class="text-button" @click="emit('update:open', false)">关闭</button>
      </div>

      <div class="history-tabs">
        <span :class="{ active: mode === 'real-llm' }">REAL LLM · Phase3/4 正式归档</span>
        <span :class="{ active: mode === 'controlled' }">CONTROLLED · E5 归档 / API 批次</span>
      </div>

      <div v-if="loading" class="state-line">读取实验索引…</div>
      <div v-else-if="error" class="state-line error">{{ error }}</div>
      <div v-else-if="!visibleItems.length && !emptyItems.length" class="state-line">暂无该类历史实验。</div>

      <div v-else class="history-list">
        <button
          v-for="item in listItems"
          :key="item.experiment_id"
          type="button"
          class="history-row"
          :class="{ selected: selected?.experiment_id === item.experiment_id }"
          @click="openDetail(item)"
        >
          <div class="history-main">
            <div class="history-title">
              <b>{{ item.title }}</b>
              <span class="kind-pill">{{ kindLabel[item.kind] ?? item.kind }}</span>
            </div>
            <span class="mono run-id">{{ item.experiment_id }}</span>
          </div>
          <div class="history-meta">
            <span>{{ formatUtc(item.created_utc) }}</span>
            <span>Trials: {{ trialLabel(item) }}</span>
            <DataSourceTag :kind="item.kind === 'real_llm' ? 'history' : 'simulated'" />
          </div>
        </button>
      </div>

      <p v-if="mode === 'controlled'" class="gap-note">
        `completed_trials=0` 表示索引未统计，不代表批次没有 trial。
        <button
          v-if="emptyItems.length"
          type="button"
          class="text-button inline-toggle"
          @click="showEmpty = !showEmpty"
        >
          {{ showEmpty ? '收起空批次' : `显示空批次（${emptyItems.length}）` }}
        </button>
      </p>

      <div v-if="detailLoading" class="state-line">读取实验详情…</div>
      <div v-else-if="detailError" class="state-line error">{{ detailError }}</div>

      <div v-if="selected" class="detail-panel">
        <div class="detail-head">
          <div>
            <span class="detail-kicker">EXPERIMENT DETAIL</span>
            <h4>{{ selected.title }}</h4>
          </div>
          <router-link class="action-link" to="/analysis">查看实验分析 →</router-link>
        </div>
        <div class="detail-grid">
          <div><span>Experiment ID</span><b class="mono">{{ selected.experiment_id }}</b></div>
          <div><span>Kind</span><b>{{ kindLabel[selected.kind] ?? selected.kind }}</b></div>
          <div><span>Created</span><b>{{ formatUtc(selected.created_utc) }}</b></div>
          <div><span>Completed Trials</span><b>{{ trialLabel(selected) }}</b></div>
          <div><span>Raw Trials</span><b>{{ selected.raw_trials }}</b></div>
          <div><span>Model</span><b>{{ selected.model ?? '未提供' }}</b></div>
        </div>
        <div class="detail-actions">
          <button type="button" class="text-button" @click="copyId(selected.experiment_id)">复制 ID</button>
          <span class="muted-line">{{ selected.path }}</span>
        </div>
        <details class="raw-evidence">
          <summary>metadata（默认折叠）</summary>
          <pre>{{ metadataJson }}</pre>
        </details>
      </div>
    </div>
  </el-drawer>
</template>

<style scoped>
.history-panel {
  display: grid;
  gap: 13px;
  padding: 18px;
  color: var(--text-primary);
}
.history-head {
  display: flex;
  justify-content: space-between;
  gap: 12px;
}
.section-kicker,
.detail-kicker {
  color: var(--brand);
  font-family: ui-monospace, Consolas, monospace;
  font-size: 12px;
  letter-spacing: 0.08em;
}
h3 {
  margin: 4px 0;
  font-size: 21px;
}
h4 {
  margin: 4px 0 0;
  font-size: 16px;
}
p {
  margin: 0;
  color: var(--text-secondary);
  font-size: 13px;
  line-height: 1.6;
}
.text-button {
  border: 0;
  background: transparent;
  color: var(--brand);
  font-size: 13px;
  cursor: pointer;
}
.history-tabs {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.history-tabs span {
  padding: 5px 8px;
  border: 1px solid var(--border);
  border-radius: 4px;
  color: var(--muted);
  font-size: 12px;
}
.history-tabs span.active {
  color: #113b8a;
  border-color: rgba(125, 161, 224, 0.48);
  background: rgba(238, 242, 249, 0.14);
}
.history-list {
  display: grid;
  gap: 5px;
  max-height: 42vh;
  overflow-y: auto;
}
.history-row {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 11px;
  border: 1px solid var(--border);
  border-radius: 7px;
  background: #e4ecf6;
  color: var(--text-primary);
  text-align: left;
  cursor: pointer;
}
.history-row:hover,
.history-row.selected {
  border-color: rgba(125, 161, 224, 0.50);
  background: rgba(238, 242, 249, 0.09);
}
.history-main {
  display: grid;
  gap: 4px;
  min-width: 0;
}
.history-title {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
}
.history-title b {
  font-size: 14px;
}
.kind-pill {
  color: var(--muted);
  font-size: 12px;
}
.run-id {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: #2b4263;
  font-size: 12px;
}
.history-meta {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--muted);
  font-size: 12px;
  white-space: nowrap;
}
.state-line {
  padding: 10px 11px;
  border: 1px solid var(--border);
  border-radius: 7px;
  color: var(--text-secondary);
  font-size: 13px;
}
.state-line.error {
  color: #8a1111;
  border-color: rgba(225, 125, 125, 0.48);
}
.gap-note {
  color: #755419;
  font-size: 12px;
}
.inline-toggle {
  margin-left: 8px;
  font-size: 12px;
}
.detail-panel {
  display: grid;
  gap: 10px;
  padding: 12px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: #e4ebf6;
}
.detail-head {
  display: flex;
  justify-content: space-between;
  gap: 10px;
  align-items: flex-start;
}
.detail-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 1px;
  background: var(--border);
  border: 1px solid var(--border);
  border-radius: 6px;
  overflow: hidden;
}
.detail-grid > div {
  display: grid;
  gap: 3px;
  padding: 8px 9px;
  background: #e4ecf6;
}
.detail-grid span {
  color: var(--muted);
  font-size: 12px;
}
.detail-grid b {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12px;
  font-weight: 500;
}
.detail-actions {
  display: flex;
  gap: 8px;
  align-items: center;
  min-width: 0;
}
.muted-line {
  color: var(--muted);
  font-size: 12px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.action-link {
  padding: 6px 9px;
  border: 1px solid var(--border);
  border-radius: 5px;
  color: #113b88;
  font-size: 12px;
  text-decoration: none;
}
.raw-evidence {
  border: 1px solid var(--border);
  border-radius: 6px;
}
.raw-evidence summary {
  padding: 8px 9px;
  color: var(--text-secondary);
  font-size: 12px;
  cursor: pointer;
}
.raw-evidence pre {
  max-height: 200px;
  margin: 0;
  padding: 9px;
  overflow: auto;
  border-top: 1px solid var(--border);
  color: #214776;
  font-size: 12px;
  white-space: pre-wrap;
  word-break: break-all;
}
@media (max-width: 760px) {
  .history-row {
    flex-direction: column;
  }
  .history-meta {
    flex-wrap: wrap;
    white-space: normal;
  }
  .detail-grid {
    grid-template-columns: 1fr;
  }
}
</style>
