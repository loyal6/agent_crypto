<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import type { ExperimentFileContent, ResultGroup } from '@/api/types'
import { exportResultGroup, fetchExperimentFile } from '@/api/experiments'
import DataSourceTag from '@/components/common/DataSourceTag.vue'
import {
  csvRowObject,
  evidenceFiles,
  fileKind,
  formatBytes,
  formatUtc,
  parseCsv,
  type CsvTable,
  type EvidenceSource
} from '@/utils/experiment-analysis'

const props = defineProps<{
  sources: EvidenceSource[]
  selectedId: string
  resultGroups: ResultGroup[]
}>()

const emit = defineEmits<{ 'update:selectedId': [value: string] }>()

const file = ref<ExperimentFileContent | null>(null)
const selectedFile = ref('')
const loading = ref(false)
const error = ref('')
const loadedAt = ref('')
let requestSeq = 0

const current = computed(
  () => props.sources.find((source) => source.id === props.selectedId) ?? null
)
const files = computed(() => evidenceFiles(current.value?.detail ?? null))
const kind = computed(() => (file.value ? fileKind(file.value.name) : 'text'))
const csv = ref<CsvTable>({ headers: [], rows: [] })
const jsonError = ref('')
const showAllColumns = ref(false)

const fileRows = computed(() => {
  const table = csv.value
  return table.rows.map((row, index) => {
    const record = csvRowObject(table, row)
    const output: Record<string, string> = { __row: String(index + 1) }
    table.headers.forEach((header, column) => {
      output[`c${column}`] = record[header] ?? ''
    })
    return output
  })
})

const columns = computed(() =>
  csv.value.headers.map((header, index) => ({ header, prop: `c${index}` }))
)

const visibleColumns = computed(() =>
  showAllColumns.value ? columns.value : columns.value.slice(0, 6)
)

const prettyJson = computed(() => {
  if (!file.value) return ''
  try {
    return JSON.stringify(JSON.parse(file.value.content), null, 2)
  } catch {
    return file.value.content
  }
})

const exporting = ref('')

function resetFile(): void {
  file.value = null
  selectedFile.value = ''
  error.value = ''
  loadedAt.value = ''
  csv.value = { headers: [], rows: [] }
  jsonError.value = ''
  showAllColumns.value = false
}

async function loadFile(path: string): Promise<void> {
  if (!current.value?.detail || !path) return
  const seq = ++requestSeq
  loading.value = true
  error.value = ''
  jsonError.value = ''
  selectedFile.value = path
  try {
    const content = await fetchExperimentFile(current.value.id, path)
    if (seq !== requestSeq) return
    file.value = content
    loadedAt.value = new Date().toLocaleString('zh-CN', { hour12: false })
    if (fileKind(path) === 'csv') {
      csv.value = parseCsv(content.content)
    } else {
      csv.value = { headers: [], rows: [] }
    }
    if (fileKind(path) === 'json') {
      try {
        JSON.parse(content.content)
      } catch {
        jsonError.value = 'JSON 解析失败，以下保留原始文本，不做字段推断。'
      }
    }
  } catch (failure) {
    if (seq !== requestSeq) return
    resetFile()
    selectedFile.value = path
    error.value = failure instanceof Error ? failure.message : '文件读取失败'
  } finally {
    if (seq === requestSeq) loading.value = false
  }
}

function selectExperiment(id: string): void {
  emit('update:selectedId', id)
}

watch(
  () => [props.selectedId, current.value?.detail] as const,
  () => {
    requestSeq += 1
    resetFile()
    const first = files.value[0]
    if (first) void loadFile(first.name)
  },
  { immediate: true }
)

async function downloadGroup(id: string): Promise<void> {
  exporting.value = id
  try {
    await exportResultGroup(id)
    ElMessage.success(`已开始下载结果组 ${id} 的 ZIP`)
  } catch (failure) {
    ElMessage.error(failure instanceof Error ? failure.message : '结果组导出失败')
  } finally {
    exporting.value = ''
  }
}
</script>

<template>
  <section class="evidence panel" id="evidence">
    <div class="section-head">
      <div>
        <div class="eyebrow">RAW / EVIDENCE</div>
        <h2>结果与证据 Explorer</h2>
        <p>从汇总指标下钻到后端允许读取的原始 CSV / JSON / 报告。读取成功表示文件可访问，需要核验时回到原始字段。</p>
      </div>
      <span class="api-chip">API 只读查询</span>
    </div>

    <div class="evidence-grid">
      <aside class="sources">
        <div class="source-title">实验来源</div>
        <button
          v-for="source in sources"
          :key="source.id"
          class="source-item"
          :class="{ active: source.id === selectedId }"
          type="button"
          @click="selectExperiment(source.id)"
        >
          <span class="source-code">{{ source.code }}</span>
          <span class="source-name">{{ source.name }}</span>
          <DataSourceTag :kind="source.nature" :label="source.natureLabel" />
          <span v-if="source.error" class="source-error">详情读取失败</span>
        </button>
      </aside>

      <div class="file-column">
        <div class="file-head">
          <div>
            <div class="file-title">{{ current?.code }} · {{ current?.name }}</div>
            <div class="file-sub">
              {{ current?.detail?.experiment_id || '未选择实验' }}
              <span v-if="current?.detail"> · {{ current.detail.files.length }} 个已列文件</span>
            </div>
          </div>
          <span v-if="current?.detail" class="mono stage">{{ current.detail.stage }}</span>
        </div>

        <div v-if="current?.error" class="inline-error">{{ current.error }}</div>
        <div v-else-if="!current?.detail" class="inline-empty">该实验详情未加载，未提供可浏览文件。</div>
        <template v-else>
          <div class="file-list">
            <button
              v-for="entry in files"
              :key="entry.name"
              type="button"
              class="file-chip"
              :class="{ active: selectedFile === entry.name }"
              @click="loadFile(entry.name)"
            >
              <span class="mono">{{ entry.name }}</span>
              <span>{{ formatBytes(entry.bytes) }}</span>
            </button>
          </div>
          <p class="filter-note">
            仅展示 .csv / .json / .txt / .md；后端拒绝 _runtime、隐藏路径、数据库与密钥文件。ZIP 归档在页面底部。
          </p>

          <div v-if="error" class="inline-error">{{ error }}</div>
          <div v-else-if="loading" class="inline-loading">读取 {{ selectedFile }} …</div>
          <div v-else-if="file" class="preview">
            <div class="preview-head">
              <div>
                <div class="preview-name mono">{{ file.name }}</div>
                <div class="preview-meta">
                  {{ file.media_type }} · {{ formatBytes(file.bytes) }} · sha256
                  <span class="mono">{{ file.sha256.slice(0, 16) }}…</span>
                </div>
              </div>
              <div class="preview-side">
                <DataSourceTag :kind="current.nature" :label="current.natureLabel" />
                <span>读取于 {{ loadedAt }}</span>
              </div>
            </div>

            <template v-if="kind === 'csv'">
              <div class="table-meta">
                {{ csv.rows.length }} 行数据 · {{ csv.headers.length }} 列
                <span v-if="csv.rows.length === 0">（空 CSV 或仅表头）</span>
                <button
                  v-if="columns.length > 6"
                  type="button"
                  class="column-toggle"
                  @click="showAllColumns = !showAllColumns"
                >
                  {{ showAllColumns ? '收起为前 6 列' : `显示全部 ${columns.length} 列` }}
                </button>
              </div>
              <el-table
                v-if="csv.headers.length"
                :data="fileRows"
                height="430"
                size="small"
                class="csv-table"
              >
                <el-table-column type="index" label="#" width="54" />
                <el-table-column
                  v-for="column in visibleColumns"
                  :key="column.prop"
                  :prop="column.prop"
                  :label="column.header"
                  min-width="130"
                  show-overflow-tooltip
                />
              </el-table>
              <div v-else class="inline-empty">文件没有可解析的表头，未填充任何默认列。</div>
            </template>

            <template v-else-if="kind === 'json'">
              <div v-if="jsonError" class="inline-error">{{ jsonError }}</div>
              <details class="json-box">
                <summary>格式化 JSON · 保留原始字段</summary>
                <pre>{{ prettyJson }}</pre>
              </details>
            </template>

            <template v-else>
              <pre class="report-text">{{ file.content }}</pre>
            </template>

            <div class="verify-note">
              文件由实验详情接口返回；页面不重新执行实验，也不把 HTTP 200 解释为结果重新验证。
            </div>
          </div>
          <div v-else class="inline-empty">选择上方文件查看原始内容。</div>
        </template>
      </div>
    </div>

    <details class="archive-box">
      <summary>结果组 ZIP 归档 · 现有 /api/results 能力</summary>
      <p>
        导出的是整个结果组，不是单个实验；ZIP 中仍排除运行时、数据库与密钥文件。页面查询时间：
        {{ formatUtc(new Date().toISOString()) }}。
      </p>
      <el-table :data="resultGroups" size="small" class="archive-table">
        <el-table-column prop="id" label="结果组" min-width="170" />
        <el-table-column prop="files" label="文件数" width="100" />
        <el-table-column label="大小" width="120">
          <template #default="{ row }">{{ formatBytes(row.bytes) }}</template>
        </el-table-column>
        <el-table-column label="校验清单" width="110">
          <template #default="{ row }">{{ row.has_checksums ? '有' : '无' }}</template>
        </el-table-column>
        <el-table-column label="操作" width="150" fixed="right">
          <template #default="{ row }">
            <el-button
              link
              type="primary"
              :loading="exporting === row.id"
              @click="downloadGroup(row.id)"
            >
              下载 ZIP
            </el-button>
          </template>
        </el-table-column>
      </el-table>
    </details>
  </section>
</template>

<style scoped>
.evidence {
  padding: 20px;
}
.section-head {
  display: flex;
  justify-content: space-between;
  gap: 20px;
  align-items: flex-start;
  margin-bottom: 16px;
}
.eyebrow {
  color: #6f8db8;
  font-size: 11px;
  letter-spacing: 0.16em;
  font-family: ui-monospace, Consolas, monospace;
}
h2 {
  margin: 4px 0 6px;
  font-size: 22px;
}
.section-head p {
  margin: 0;
  color: var(--text-secondary);
  line-height: 1.6;
  max-width: 780px;
}
.api-chip {
  border: 1px solid rgba(76, 141, 255, 0.45);
  color: #8bb8ff;
  border-radius: 999px;
  padding: 4px 9px;
  font-size: 11px;
  white-space: nowrap;
}
.evidence-grid {
  display: grid;
  grid-template-columns: 250px minmax(0, 1fr);
  gap: 16px;
  align-items: start;
}
.sources {
  border: 1px solid var(--border);
  border-radius: 8px;
  background: #0d1624;
  overflow: hidden;
}
.source-title {
  padding: 10px 12px;
  color: #7f93b2;
  font-size: 11px;
  border-bottom: 1px solid var(--border);
}
.source-item {
  display: grid;
  grid-template-columns: 40px minmax(0, 1fr);
  gap: 6px 8px;
  width: 100%;
  padding: 10px 12px;
  border: 0;
  border-bottom: 1px solid #172337;
  background: transparent;
  color: var(--text-secondary);
  text-align: left;
  cursor: pointer;
}
.source-item:hover,
.source-item.active {
  background: #14233a;
}
.source-item.active {
  box-shadow: inset 2px 0 0 var(--brand);
}
.source-code {
  font-family: ui-monospace, Consolas, monospace;
  color: #8bb8ff;
  font-size: 11px;
}
.source-name {
  font-size: 12px;
  color: var(--text-primary);
  line-height: 1.4;
}
.source-item :deep(.source-tag) {
  grid-column: 2;
  justify-self: start;
}
.source-error {
  grid-column: 2;
  color: var(--deny);
  font-size: 10px;
}
.file-column {
  border: 1px solid var(--border);
  border-radius: 8px;
  background: #0d1624;
  min-height: 320px;
  padding: 14px;
}
.file-head {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  align-items: flex-start;
}
.file-title {
  font-weight: 600;
}
.file-sub {
  color: var(--text-secondary);
  font-size: 11px;
  margin-top: 4px;
}
.stage {
  color: #8bb8ff;
  font-size: 11px;
}
.file-list {
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
  margin: 13px 0 8px;
}
.file-chip {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  border: 1px solid #2a3d5d;
  background: #101c2e;
  color: var(--text-secondary);
  border-radius: 5px;
  padding: 5px 8px;
  font-size: 11px;
  cursor: pointer;
}
.file-chip.active {
  border-color: var(--brand);
  color: #dceaff;
  background: rgba(76, 141, 255, 0.12);
}
.filter-note {
  color: #7288a8;
  font-size: 11px;
  line-height: 1.5;
  margin: 0 0 12px;
}
.preview {
  border-top: 1px solid var(--border);
  padding-top: 12px;
}
.preview-head {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  align-items: flex-start;
  margin-bottom: 8px;
}
.preview-name {
  color: #dceaff;
  font-size: 12px;
}
.preview-meta {
  color: #7288a8;
  font-size: 10px;
  margin-top: 4px;
}
.preview-side {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 5px;
  color: #7288a8;
  font-size: 10px;
}
.table-meta {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  font-size: 11px;
  color: var(--text-secondary);
  margin: 8px 0;
}
.column-toggle {
  margin-left: auto;
  border: 1px solid var(--border);
  border-radius: 999px;
  background: transparent;
  color: var(--accent, #7cb8ff);
  padding: 3px 9px;
  font-size: 11px;
  cursor: pointer;
}
.column-toggle:hover {
  border-color: var(--accent, #7cb8ff);
}
.csv-table {
  width: 100%;
  border: 1px solid var(--border);
}
.json-box {
  border: 1px solid var(--border);
  border-radius: 6px;
  background: #09111d;
}
.json-box summary {
  cursor: pointer;
  padding: 9px 11px;
  color: #8bb8ff;
  font-size: 11px;
}
.json-box pre,
.report-text {
  margin: 0;
  padding: 12px;
  max-height: 470px;
  overflow: auto;
  color: #c5d4ea;
  font-family: ui-monospace, Consolas, monospace;
  font-size: 11px;
  line-height: 1.55;
  white-space: pre-wrap;
  word-break: break-word;
}
.report-text {
  border: 1px solid var(--border);
  border-radius: 6px;
  background: #09111d;
}
.verify-note {
  color: #7288a8;
  font-size: 10px;
  margin-top: 9px;
  line-height: 1.5;
}
.inline-error,
.inline-empty,
.inline-loading {
  border: 1px dashed #2a3d5d;
  border-radius: 6px;
  padding: 14px;
  color: var(--text-secondary);
  font-size: 12px;
}
.inline-error {
  border-color: rgba(239, 99, 99, 0.45);
  color: #ffaaaa;
}
.archive-box {
  margin-top: 16px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: #0d1624;
  padding: 0 14px 14px;
}
.archive-box summary {
  cursor: pointer;
  padding: 13px 0;
  color: #8bb8ff;
  font-size: 12px;
}
.archive-box p {
  color: var(--text-secondary);
  font-size: 11px;
  margin: 0 0 10px;
}
.archive-table {
  width: 100%;
}
@media (max-width: 900px) {
  .evidence-grid {
    grid-template-columns: 1fr;
  }
  .sources {
    display: grid;
    grid-template-columns: 1fr 1fr;
  }
  .source-title {
    grid-column: 1 / -1;
  }
  .source-item {
    border-right: 1px solid #172337;
  }
  .section-head {
    flex-direction: column;
  }
}
@media (max-width: 560px) {
  .sources {
    grid-template-columns: 1fr;
  }
  .preview-head {
    flex-direction: column;
  }
  .preview-side {
    align-items: flex-start;
  }
}
</style>
