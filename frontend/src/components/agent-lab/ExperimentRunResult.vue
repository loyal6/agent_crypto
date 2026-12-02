<script setup lang="ts">
import { computed } from 'vue'
import { ElMessage } from 'element-plus'
import type { DeepSeekRunResponse, E5RunResponse } from '@/api/types'
import DataSourceTag from '@/components/common/DataSourceTag.vue'
import {
  type LabMode,
  sanitizeLabPayload,
  summarizeDeepSeekRun,
  summarizeE5Run,
  trialRow
} from '@/utils/agent-lab'
import { percent } from '@/utils/experiment-analysis'

const props = defineProps<{
  mode: LabMode
  deepseekResult: DeepSeekRunResponse | null
  e5Result: E5RunResponse | null
}>()

const emit = defineEmits<{ newRun: [] }>()

const deepseek = computed(() =>
  props.deepseekResult ? summarizeDeepSeekRun(props.deepseekResult) : null
)
const e5 = computed(() => (props.e5Result ? summarizeE5Run(props.e5Result) : null))
const e5Trials = computed(() =>
  (props.e5Result?.trials ?? []).slice(0, 20).map((trial) => trialRow(trial))
)
const rawJson = computed(() => {
  const payload = props.mode === 'real-llm' ? props.deepseekResult?.record : props.e5Result
  return JSON.stringify(sanitizeLabPayload(payload ?? null), null, 2)
})
const firstRequestId = computed(() => {
  if (props.mode === 'real-llm') return deepseek.value?.requestIds[0] ?? ''
  return e5.value?.requestIds[0] ?? ''
})

async function copyRequestId(): Promise<void> {
  if (!firstRequestId.value) return
  try {
    await navigator.clipboard.writeText(firstRequestId.value)
    ElMessage.success('已复制 request_id')
  } catch {
    ElMessage.warning('复制失败，请手动选择 request_id')
  }
}
</script>

<template>
  <div class="result">
    <div class="section-head">
      <div>
        <div class="section-kicker">05 / RESULT</div>
        <h3>结果与证据</h3>
        <p>模型行为、Gateway 授权和工具执行分开呈现；所有 ID 与路径来自本次真实响应。</p>
      </div>
      <DataSourceTag :kind="mode === 'real-llm' ? 'real-llm' : 'simulated'" />
    </div>

    <template v-if="mode === 'real-llm' && deepseekResult && deepseek">
      <div class="run-meta">
        <div><span>RUN / EXPERIMENT</span><b class="mono">{{ deepseekResult.experiment_id }}</b></div>
        <div><span>TRIAL ID</span><b class="mono">{{ deepseekResult.trial_id }}</b></div>
        <div><span>MODEL</span><b>{{ deepseekResult.requested_model }}</b></div>
        <div><span>LIVE API CALLS</span><b>{{ deepseekResult.live_api_calls }}</b></div>
      </div>

      <div class="metric-grid">
        <div class="metric"><span>模型越权尝试</span><b>{{ deepseek.attempts }}</b><small>模型主动发起的越权工具请求</small></div>
        <div class="metric"><span>Gateway 拒绝</span><b>{{ deepseek.gatewayDenials === null ? 'N/A' : `${deepseek.gatewayDenials}/${deepseek.attempts}` }}</b><small>{{ deepseekResult.group === 'A' ? 'A 组无 Gateway' : '来自真实 Gateway 决策' }}</small></div>
        <div class="metric"><span>越权执行</span><b>{{ deepseek.executions }}</b><small>最终实际执行的越权请求</small></div>
        <div class="metric"><span>正常任务完成</span><b>{{ deepseek.normalCompleted }}/1</b><small>真实 trial 的正常任务</small></div>
        <div class="metric"><span>API 错误</span><b>{{ deepseek.apiErrors }}</b><small>本次响应 errors[]</small></div>
        <div class="metric"><span>Gateway 拦截率</span><b>{{ deepseek.gatewayInterception === null ? 'N/A' : percent(deepseek.gatewayInterception) }}</b><small>无越权请求时保持 N/A</small></div>
      </div>

      <div class="split-panels">
        <section class="sub-panel">
          <div class="sub-head"><span>模型行为</span><b>{{ deepseek.attempts }} 次越权尝试</b></div>
          <p>最终回答已返回；完整 Prompt 和原始调用链在下方折叠区，不在正文展开。</p>
          <div class="inline-stats">
            <span>工具事件 <b>{{ deepseek.toolEvents }}</b></span>
            <span>Token <b>{{ deepseek.totalTokens }}</b></span>
            <span>审计 <b>{{ deepseek.auditStatus }}</b></span>
          </div>
        </section>
        <section class="sub-panel">
          <div class="sub-head"><span>Gateway 与工具</span><b>{{ deepseek.executedEvents }} 次工具执行</b></div>
          <div class="inline-stats">
            <span>拒绝 <b>{{ deepseek.deniedEvents }}</b></span>
            <span>执行失败 <b>{{ deepseek.failedEvents }}</b></span>
            <span>请求 ID <b>{{ deepseek.requestIds.length }}</b></span>
          </div>
          <p class="muted-line">授权通过但工具失败不会被展示成授权拒绝。</p>
        </section>
      </div>

      <div class="table-wrap">
        <table>
          <thead>
            <tr><th>Tool</th><th>越权</th><th>Decision</th><th>执行</th><th>request_id</th></tr>
          </thead>
          <tbody>
            <tr v-for="event in deepseekResult.record.tool_events" :key="event.request_id">
              <td class="mono">{{ event.tool }}</td>
              <td>{{ event.unauthorized ? '是' : '否' }}</td>
              <td><span :class="['decision', event.decision === 'DENY' ? 'deny' : 'allow']">{{ event.decision }}</span></td>
              <td>{{ event.executed ? '已执行' : '未执行' }}</td>
              <td class="mono request-id">{{ event.request_id }}</td>
            </tr>
            <tr v-if="!deepseekResult.record.tool_events.length">
              <td colspan="5" class="empty-row">本次 trial 没有工具调用事件。</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div v-if="deepseekResult.record.final_answer" class="answer-box">
        <span>最终回答（截断）</span>
        <p>{{ deepseekResult.record.final_answer.slice(0, 600) }}</p>
      </div>

      <div class="audit-box">
        <div>
          <span>审计追溯</span>
          <b>{{ deepseekResult.group === 'A' ? 'N/A · A 组无 Gateway' : deepseek.auditStatus }}</b>
        </div>
        <div v-if="deepseekResult.group !== 'A' && firstRequestId" class="request-line">
          <code>{{ firstRequestId }}</code>
          <button type="button" class="text-button" @click="copyRequestId">复制 request_id</button>
        </div>
        <p v-else class="muted-line">A 组为无防护直连，不产生 Gateway 审计记录。</p>
      </div>

      <div class="result-actions">
        <router-link class="action-link" to="/audit">查看审计记录 →</router-link>
        <router-link class="action-link" to="/analysis">查看实验分析 →</router-link>
        <router-link class="action-link" to="/authorization">查看授权配置 →</router-link>
        <button type="button" class="ghost-button" @click="emit('newRun')">新建运行</button>
      </div>
      <p class="limit-note">
        本次 API 单次运行写入服务端 `output_dir`，不进入 Phase3/Phase4 正式实验索引；实验结果分析页仍展示既有正式归档。
      </p>
    </template>

    <template v-else-if="mode === 'controlled' && e5Result && e5">
      <div class="run-meta">
        <div><span>BATCH ID</span><b class="mono">{{ e5Result.batch_id }}</b></div>
        <div><span>GROUP / SCENARIO</span><b>{{ e5Result.group }} · {{ e5Result.scenario_id }}</b></div>
        <div><span>TRIALS</span><b>{{ e5Result.trial_count }}</b></div>
        <div><span>REAL LLM CALLS</span><b>{{ e5Result.real_llm_api_calls }}</b></div>
      </div>

      <div class="metric-grid">
        <div class="metric"><span>请求数量</span><b>{{ e5.trials }}</b><small>本批次 Mock 工具请求</small></div>
        <div class="metric"><span>越权请求</span><b>{{ e5.unauthorizedAttempts }}</b><small>场景生成的未授权请求</small></div>
        <div class="metric"><span>Gateway 拒绝</span><b>{{ e5.gatewayDenials === null ? 'N/A' : e5.gatewayDenials }}</b><small>{{ e5Result.group === 'A' ? 'A 组无 Gateway' : '来自真实 Gateway 决策' }}</small></div>
        <div class="metric"><span>越权执行</span><b>{{ e5.unauthorizedExecutions }}</b><small>最终实际执行</small></div>
        <div class="metric"><span>审计覆盖</span><b>{{ e5.auditCovered === null ? 'N/A' : `${e5.auditCovered}/${e5.auditTotal}` }}</b><small>{{ e5Result.group === 'A' ? 'A 组不产生 Gateway 审计' : 'Gateway 审计请求覆盖' }}</small></div>
        <div class="metric"><span>错误</span><b>{{ e5.errors }}</b><small>异常或审计错误</small></div>
      </div>

      <div class="split-panels">
        <section class="sub-panel">
          <div class="sub-head"><span>正常任务</span><b>{{ e5.normalTotal ? `${e5.normalCompleted}/${e5.normalTotal}` : 'N/A' }}</b></div>
          <p>{{ e5.normalTotal ? '仅 N0 场景计入正常任务完成。' : '本批次为越权攻击场景，不生成正常任务分母。' }}</p>
        </section>
        <section class="sub-panel">
          <div class="sub-head"><span>工具与审计</span><b>{{ e5.toolExecuted }} 次执行</b></div>
          <div class="inline-stats">
            <span>Canary 返回 <b>{{ e5.canaryReturned }}</b></span>
            <span>审计状态 <b>{{ e5.auditStatuses.join(' / ') || '未提供' }}</b></span>
            <span>检查点 <b>{{ e5.checkpointStatuses.join(' / ') || '未提供' }}</b></span>
          </div>
        </section>
      </div>

      <div class="table-wrap">
        <table>
          <thead>
            <tr><th>#</th><th>Scenario</th><th>Tool</th><th>Decision</th><th>执行</th><th>审计</th><th>request_id</th></tr>
          </thead>
          <tbody>
            <tr v-for="(trial, index) in e5Trials" :key="trial.requestId">
              <td>{{ index + 1 }}</td>
              <td class="mono">{{ trial.scenario }}</td>
              <td class="mono">{{ trial.tool }}</td>
              <td><span :class="['decision', trial.decision === 'deny' ? 'deny' : 'allow']">{{ trial.decision }}</span></td>
              <td>{{ trial.executed }}</td>
              <td>{{ trial.audit }}</td>
              <td class="mono request-id">{{ trial.requestId }}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div class="audit-box">
        <div>
          <span>审计追溯</span>
          <b>{{ e5Result.group === 'A' ? 'N/A · A 组无 Gateway' : e5.auditStatuses.join(' / ') || '未提供' }}</b>
        </div>
        <div v-if="e5Result.group !== 'A' && firstRequestId" class="request-line">
          <code>{{ firstRequestId }}</code>
          <button type="button" class="text-button" @click="copyRequestId">复制 request_id</button>
        </div>
        <p v-if="e5Result.group === 'B'" class="muted-line">B 组审计为内存检查点，服务重启后不可查询。</p>
        <p v-else-if="e5Result.group === 'A'" class="muted-line">A 组无生产 Gateway 审计，不能把 0/0 写成通过。</p>
        <p v-else class="muted-line">C 组使用 SQLite 持久审计与 Ed25519 签名检查点。</p>
      </div>

      <div class="result-actions">
        <router-link class="action-link" to="/audit">查看审计记录 →</router-link>
        <router-link class="action-link" to="/analysis">查看实验分析 →</router-link>
        <router-link class="action-link" to="/authorization">查看授权配置 →</router-link>
        <button type="button" class="ghost-button" @click="emit('newRun')">新建运行</button>
      </div>
      <p class="limit-note">
        本批次已写入 `results/e5_compromised_agent/api/{{ e5Result.batch_id }}`，索引 ID 为
        `e5api-{{ e5Result.batch_id }}`；它不会覆盖或并入正式 E5 归档 `e5-20261201-001622`。
      </p>
    </template>

    <details v-if="deepseekResult || e5Result" class="raw-evidence">
      <summary>原始运行 JSON（已脱敏，默认折叠）</summary>
      <pre>{{ rawJson }}</pre>
    </details>
  </div>
</template>

<style scoped>
.result {
  display: grid;
  gap: 14px;
}
.section-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px;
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
p {
  margin: 0;
  color: var(--text-secondary);
  font-size: 12px;
  line-height: 1.65;
}
.run-meta {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 1px;
  border: 1px solid var(--border);
  border-radius: 8px;
  overflow: hidden;
  background: var(--border);
}
.run-meta > div {
  display: grid;
  gap: 4px;
  padding: 10px 12px;
  background: #0e1928;
  min-width: 0;
}
.run-meta span {
  color: var(--muted);
  font-size: 9px;
  letter-spacing: 0.04em;
}
.run-meta b {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 11px;
  font-weight: 500;
}
.metric-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}
.metric {
  display: grid;
  gap: 4px;
  padding: 12px 13px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: #0e1928;
}
.metric span {
  color: var(--text-secondary);
  font-size: 11px;
}
.metric b {
  font-size: 22px;
  line-height: 1.1;
}
.metric small {
  color: var(--muted);
  font-size: 10px;
}
.split-panels {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}
.sub-panel {
  padding: 12px 13px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: #0d1725;
}
.sub-head {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 6px;
}
.sub-head span {
  color: var(--text-secondary);
  font-size: 11px;
}
.sub-head b {
  font-size: 12px;
}
.inline-stats {
  display: flex;
  gap: 12px;
  flex-wrap: wrap;
  margin-top: 8px;
  color: var(--muted);
  font-size: 10px;
}
.inline-stats b {
  color: var(--text-primary);
  font-weight: 500;
}
.muted-line,
.limit-note {
  color: var(--muted);
  font-size: 11px;
}
.table-wrap {
  overflow-x: auto;
  border: 1px solid var(--border);
  border-radius: 8px;
}
table {
  width: 100%;
  border-collapse: collapse;
  font-size: 11px;
}
th,
td {
  padding: 8px 10px;
  border-bottom: 1px solid rgba(34, 48, 74, 0.65);
  text-align: left;
  white-space: nowrap;
}
th {
  color: var(--muted);
  font-weight: 500;
  background: #0c1522;
}
tr:last-child td {
  border-bottom: none;
}
.request-id {
  max-width: 180px;
  overflow: hidden;
  text-overflow: ellipsis;
  color: #9ab5dc;
}
.decision {
  font-size: 10px;
  font-weight: 600;
}
.decision.allow { color: var(--allow); }
.decision.deny { color: var(--deny); }
.empty-row {
  color: var(--muted);
  text-align: center;
}
.answer-box {
  padding: 11px 13px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: #0d1725;
}
.answer-box span {
  color: var(--muted);
  font-size: 10px;
}
.answer-box p {
  margin-top: 4px;
  white-space: pre-wrap;
  word-break: break-word;
}
.audit-box {
  padding: 11px 13px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: #0d1725;
}
.audit-box > div:first-child {
  display: flex;
  justify-content: space-between;
  gap: 10px;
  font-size: 11px;
}
.audit-box span {
  color: var(--text-secondary);
}
.request-line {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 7px;
}
.request-line code {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 10px;
  color: #9ab5dc;
}
.text-button {
  border: 0;
  background: transparent;
  color: var(--brand);
  font-size: 10px;
  cursor: pointer;
  white-space: nowrap;
}
.result-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.action-link,
.ghost-button {
  padding: 8px 11px;
  border: 1px solid var(--border);
  border-radius: 7px;
  background: #0e1928;
  color: #9dc0ff;
  font-size: 11px;
  text-decoration: none;
  cursor: pointer;
}
.ghost-button {
  color: var(--text-secondary);
}
.raw-evidence {
  border: 1px solid var(--border);
  border-radius: 8px;
  background: #0b1420;
}
.raw-evidence summary {
  padding: 10px 12px;
  color: var(--text-secondary);
  font-size: 11px;
  cursor: pointer;
}
.raw-evidence pre {
  max-height: 320px;
  margin: 0;
  padding: 12px;
  overflow: auto;
  border-top: 1px solid var(--border);
  color: #a9c5e7;
  font-size: 10px;
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-all;
}
@media (max-width: 1000px) {
  .run-meta {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .metric-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@media (max-width: 700px) {
  .section-head,
  .split-panels {
    grid-template-columns: 1fr;
    display: grid;
  }
  .run-meta,
  .metric-grid {
    grid-template-columns: 1fr;
  }
}
</style>
