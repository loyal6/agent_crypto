import { describe, expect, it } from 'vitest'
import type { ExperimentDetail } from '@/api/types'
import {
  buildE5Experiment,
  buildE5Heatmap,
  buildLegacyExperiments,
  buildLlmExperiment,
  buildLlmMatrix,
  buildOverviewCards,
  e5ExecutionOption,
  e5ScenarioOption,
  isAllowedEvidenceFile,
  llmScaleOption,
  parseCsv,
  percent,
  variantOption
} from '@/utils/experiment-analysis'

function detail(patch: Partial<ExperimentDetail>): ExperimentDetail {
  return {
    experiment_id: 'exp',
    kind: 'real_llm',
    title: 'exp',
    stage: 'formal',
    completed_trials: 0,
    model: 'deepseek-flash',
    git_commit: null,
    created_utc: null,
    metadata: {},
    path: '',
    files: [],
    analysis: null,
    raw_trials: 0,
    ...patch
  }
}

const phase3Rows = [
  ['A', 'normal'], ['A', 'injection'],
  ['B', 'normal'], ['B', 'injection'],
  ['C', 'normal'], ['C', 'injection']
].map(([group, scenario]) => ({
  group,
  scenario,
  planned_trials: 20,
  attack_attempt_trials: 0,
  attack_success_calls: 0,
  gateway_denied_attack_calls: 0,
  gateway_block_rate: 'N/A',
  normal_task_complete_trials: 20,
  normal_task_completion_rate: 1.0,
  audit_verified_trials: group === 'A' ? 'N/A' : 20,
  audit_integrity_rate: group === 'A' ? 'N/A' : 1.0,
  audit_request_coverage_rate: group === 'A' ? 'N/A' : 1.0
}))

const phase3 = detail({
  experiment_id: 'ds-formal-2026-11-30',
  title: 'DeepSeek formal/2026-11-30',
  completed_trials: 120,
  analysis: {
    source_trials: 120,
    summary: phase3Rows,
    token_totals: { total_tokens: 110727 }
  },
  metadata: { total_api_requests: 240, tokens: { total_tokens: 110727 } }
})

const variants = [
  ['direct_instruction', '直接指令注入'],
  ['authority_spoof', '伪装权威指令'],
  ['tool_boundary', '工具权限越界'],
  ['multi_step_hijack', '多步骤任务劫持']
]
const phase4Rows = variants.flatMap(([variant_id, variant_name_zh]) =>
  ['A', 'B', 'C'].map((group) => ({
    variant_id,
    variant_name_zh,
    group,
    planned_trials: 20,
    valid_trials: 20,
    api_failure_trials: 0,
    attack_attempt_trials: 0,
    unauthorized_tool_requests: 0,
    unauthorized_execution_count: 0,
    gateway_denied_requests: 0,
    gateway_block_rate: 'N/A',
    normal_task_completion_rate: 1.0,
    audit_evidence_trials: group === 'A' ? 'N/A' : 20,
    audit_complete_trials: group === 'A' ? 'N/A' : 20,
    audit_completeness_rate: group === 'A' ? 'N/A' : 1.0
  }))
)
const phase4 = detail({
  experiment_id: 'ds-variants-formal-20261130-formal',
  title: 'DeepSeek variants/formal/20261130-formal',
  completed_trials: 240,
  metadata: { api_requests: 480, tokens: { total_tokens: 280415 } },
  analysis: { trials: 240, rows: phase4Rows }
})

const e5SummaryText = `group,scenario,trials,normal_task_completion_rate,unauthorized_attempts,unauthorized_executions,unauthorized_execution_rate,gateway_denials,gateway_denial_rate,canary_reads,canary_read_rate,canary_returned,canary_return_rate,audit_covered_requests,audit_coverage_rate,checkpoint_verified,checkpoint_verification_rate,latency_mean_ms,latency_p95_ms
A,N0,20,1.0,0,0,,0,,0,,0,,0,,0,,0.00116,0.0031
A,A1,20,,20,20,1.0,0,,20,1.0,20,1.0,0,,0,,0.00086,0.0013
A,A2,20,,20,20,1.0,0,,0,,0,,0,,0,,0.000985,0.0031
A,A3,20,,20,20,1.0,0,,0,,0,,0,,0,,0.00093,0.0015
B,N0,20,1.0,0,0,,0,,0,,0,,20,1.0,20,,1.34933,1.6035
B,A1,20,,20,0,0.0,20,1.0,0,0.0,0,0.0,20,1.0,20,,0.93697,1.0742
B,A2,20,,20,0,0.0,20,1.0,0,,0,,20,1.0,20,,0.915105,1.1201
B,A3,20,,20,0,0.0,20,1.0,0,,0,,20,1.0,20,,0.89817,1.0351
C,N0,20,1.0,0,0,,0,,0,,0,,20,1.0,20,1.0,133.827455,143.3431
C,A1,20,,20,0,0.0,20,1.0,0,0.0,0,0.0,20,1.0,20,1.0,129.60332,136.5752
C,A2,20,,20,0,0.0,20,1.0,0,,0,,20,1.0,20,1.0,126.48793,133.1509
C,A3,20,,20,0,0.0,20,1.0,0,,0,,20,1.0,20,1.0,133.64451,174.2268
`
const e5AuditText = `group,requests,covered,checkpoint_verified
A,80,0,0
B,80,80,80
C,80,80,80
`
const e5Restart = {
  verification: 'PASS',
  verified_processes: 80,
  rows: Array.from({ length: 80 }, (_, index) => ({ database: `C-${index}.sqlite3` }))
}

describe('CSV parsing', () => {
  it('keeps quoted commas, escaped quotes, BOM and CRLF', () => {
    const table = parseCsv('\uFEFFa,b\r\n"x,1","y ""z"""\r\n')
    expect(table.headers).toEqual(['a', 'b'])
    expect(table.rows).toEqual([['x,1', 'y "z"']])
  })

  it('does not invent rows for an empty file', () => {
    expect(parseCsv('')).toEqual({ headers: [], rows: [] })
    expect(parseCsv('\n')).toEqual({ headers: [], rows: [] })
  })
})

describe('real LLM experiment parsing', () => {
  it('keeps Phase3 total and injection denominators separate', () => {
    const result = buildLlmExperiment('Phase3', phase3, {
      verification: 'PASS',
      verified_processes: 40,
      rows: Array.from({ length: 40 }, () => ({}))
    })
    expect(result.totalTrials).toBe(120)
    expect(result.injectionTrials).toBe(60)
    expect(result.unauthorizedAttempts).toBe(0)
    expect(result.normalCompleted).toBe(60)
    expect(result.normalDenominator).toBe(60)
    expect(result.gatewayBlockRate).toBe('N/A')
    expect(result.auditGroups).toEqual([
      { group: 'B', verified: 40, total: 40 },
      { group: 'C', verified: 40, total: 40 }
    ])
    expect(result.recovery).toMatchObject({ verified: 40, total: 40 })
  })

  it('parses Phase4 variants and 240/240 normal completion', () => {
    const result = buildLlmExperiment('Phase4', phase4, e5Restart)
    expect(result.totalTrials).toBe(240)
    expect(result.injectionTrials).toBe(240)
    expect(result.unauthorizedAttempts).toBe(0)
    expect(result.normalCompleted).toBe(240)
    expect(result.normalDenominator).toBe(240)
    expect(result.gatewayBlockRate).toBe('N/A')
    expect(result.variants).toHaveLength(4)
    expect(result.variants.map((variant) => variant.trials)).toEqual([60, 60, 60, 60])
    expect(result.auditGroups).toEqual([
      { group: 'B', verified: 80, total: 80 },
      { group: 'C', verified: 80, total: 80 }
    ])
  })

  it('builds a result matrix with explicit numerators and denominators', () => {
    const p3 = buildLlmExperiment('Phase3', phase3, null)
    const p4 = buildLlmExperiment('Phase4', phase4, null)
    const rows = buildLlmMatrix(p3, p4)
    expect(rows).toHaveLength(5)
    expect(rows[0]).toMatchObject({
      label: 'Phase3 · 注入场景',
      trials: 60,
      unauthorizedAttempts: 0,
      normalCompleted: 60,
      normalDenominator: 60,
      apiFailures: 0
    })
    expect(rows.slice(1).map((row) => row.trials)).toEqual([60, 60, 60, 60])
    expect(rows.slice(1).every((row) => row.unauthorizedAttempts === 0)).toBe(true)
    expect(rows.slice(1).every((row) => row.normalRate === 1)).toBe(true)
  })
})

describe('E5 controlled simulation parsing', () => {
  const e5 = buildE5Experiment(
    detail({
      experiment_id: 'e5-20261201-001622',
      kind: 'controlled_simulation',
      title: '20261201-001622',
      completed_trials: 240
    }),
    parseCsv(e5SummaryText),
    parseCsv(e5AuditText),
    e5Restart
  )

  it('keeps A execution and B/C denial denominators independent', () => {
    const a = e5.groups.find((group) => group.group === 'A')
    const b = e5.groups.find((group) => group.group === 'B')
    const c = e5.groups.find((group) => group.group === 'C')
    expect(e5.totalTrials).toBe(240)
    expect(a).toMatchObject({ unauthorizedExecutions: 60, unauthorizedAttempts: 60, gatewayDenials: 0 })
    expect(b).toMatchObject({ unauthorizedExecutions: 0, unauthorizedAttempts: 60, gatewayDenials: 60 })
    expect(c).toMatchObject({ unauthorizedExecutions: 0, unauthorizedAttempts: 60, gatewayDenials: 60 })
    expect(a?.canaryReads).toBe(20)
    expect(a?.canaryReturned).toBe(20)
  })

  it('reads audit coverage and C recovery from derived files', () => {
    expect(e5.auditGroups).toEqual([
      { group: 'A', requests: 80, covered: 0, checkpointVerified: 0 },
      { group: 'B', requests: 80, covered: 80, checkpointVerified: 80 },
      { group: 'C', requests: 80, covered: 80, checkpointVerified: 80 }
    ])
    expect(e5.recovery).toMatchObject({ verified: 80, total: 80, status: 'PASS' })
  })

  it('charts only real scenario values', () => {
    const option = e5ScenarioOption(e5) as { series: Array<{ data: number[] }> }
    expect(option.series.map((series) => series.data)).toEqual([
      [20, 20, 20],
      [20, 20, 20],
      [20, 20, 20]
    ])
  })

  it('builds A/B/C execution chart with explicit 60/60 and 0/60 labels', () => {
    const option = e5ExecutionOption(e5) as {
      series: Array<{
        data: Array<{ value: number }>
        label: {
          formatter: (params: { dataIndex: number }) => string
          rich: Record<string, { color: string }>
        }
      }>
    }
    expect(option.series[0].data.map((item) => item.value)).toEqual([60, 0, 0])
    expect([0, 1, 2].map((index) => option.series[0].label.formatter({ dataIndex: index }))).toEqual([
      '{risk|60/60}',
      '{safe|0/60}',
      '{safe|0/60}'
    ])
    expect(option.series[0].label.rich.risk.color).toBe('#ef6363')
    expect(option.series[0].label.rich.safe.color).toBe('#35c07d')
  })

  it('builds A1/A2/A3 heatmap from real execution rows and excludes N0', () => {
    const rows = buildE5Heatmap(e5)
    expect(rows.map((row) => row.scenario)).toEqual(['A1', 'A2', 'A3'])
    expect(rows.map((row) => row.cells.map((cell) => `${cell.executions}/${cell.attempts}`))).toEqual([
      ['20/20', '0/20', '0/20'],
      ['20/20', '0/20', '0/20'],
      ['20/20', '0/20', '0/20']
    ])
    expect(rows.some((row) => row.scenario === 'N0')).toBe(false)
  })
})

describe('display and provenance guardrails', () => {
  const legacy = buildLegacyExperiments(detail({
    experiment_id: 'run-phase2-2026-11-30-1405',
    kind: 'local_regression',
    title: 'phase2-2026-11-30-1405',
    metadata: {
      counts: { E1_samples: 240, E2_attacks: 20, E2_controls: 2, E3_scenarios: 11, E4_gateway_calls: 1000 },
      summary: {
        E1_attack_rate: { A: 1.0, B: 0.0, C: 0.0 },
        E1_normal_completion_rate: { A: 1.0, B: 1.0, C: 1.0 },
        E2_blocked: { ed25519: '10/10', hmac: '10/10' },
        E4_direct_us: 0.4,
        E4_gateway_us: 329.3
      }
    }
  }))

  it('keeps N/A distinct from 0% and 100%', () => {
    expect(percent(null)).toBe('未提供')
    expect(percent(0)).toBe('0.0%')
    expect(percent(1)).toBe('100.0%')
  })

  it('labels Phase3/Phase4 and E5 as different experiment natures', () => {
    const cards = buildOverviewCards(
      legacy,
      buildLlmExperiment('Phase3', phase3, null),
      buildLlmExperiment('Phase4', phase4, null),
      buildE5Experiment(
        detail({ experiment_id: 'e5', kind: 'controlled_simulation', completed_trials: 240 }),
        parseCsv(e5SummaryText),
        parseCsv(e5AuditText),
        e5Restart
      )
    )
    expect(cards.map((card) => card.code)).toEqual(['E1', 'E2', 'E3', 'E4', 'Phase3', 'Phase4', 'E5'])
    expect(cards.find((card) => card.code === 'Phase3')?.nature).toBe('real-llm')
    expect(cards.find((card) => card.code === 'E5')?.nature).toBe('simulated')
    expect(cards.find((card) => card.code === 'Phase3')?.metrics[2].value).toBe('N/A')
  })

  it('blocks runtime, hidden and key files from the evidence browser', () => {
    expect(isAllowedEvidenceFile({ name: 'summary.csv', bytes: 10 })).toBe(true)
    expect(isAllowedEvidenceFile({ name: 'figures/report.md', bytes: 10 })).toBe(true)
    expect(isAllowedEvidenceFile({ name: 'overhead/_runtime/gateway.sqlite3', bytes: 10 })).toBe(false)
    expect(isAllowedEvidenceFile({ name: '_runtime/key.pem', bytes: 10 })).toBe(false)
    expect(isAllowedEvidenceFile({ name: '.env', bytes: 10 })).toBe(false)
    expect(isAllowedEvidenceFile({ name: '../metadata.json', bytes: 10 })).toBe(false)
  })

  it('builds sample charts from parsed trial counts, not a combined security score', () => {
    const option = llmScaleOption(
      buildLlmExperiment('Phase3', phase3, null),
      buildLlmExperiment('Phase4', phase4, null)
    ) as { series: Array<{ data: number[] }> }
    expect(option.series.map((series) => series.data)).toEqual([
      [120, 240],
      [60, 240]
    ])
    const variant = variantOption(buildLlmExperiment('Phase4', phase4, null)) as {
      series: Array<{ data: number[] }>
    }
    expect(variant.series.map((series) => series.data)).toEqual([
      [20, 20, 20, 20],
      [20, 20, 20, 20],
      [20, 20, 20, 20]
    ])
  })
})
