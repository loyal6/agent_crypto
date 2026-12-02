import { describe, expect, it } from 'vitest'
import type {
  DeepSeekRunResponse,
  DeepSeekStatus,
  E5RunResponse,
  E5ScenarioId,
  E5Trial
} from '@/api/types'
import {
  buildPreflight,
  controlledConfigSummary,
  preflightCanRun,
  realConfigSummary,
  runConfirmation,
  runStatusLabel,
  sanitizeLabPayload,
  summarizeDeepSeekRun,
  summarizeE5Run,
  trialRow,
  validateControlledConfig,
  validateRealConfig,
  type ControlledLabConfig,
  type RealLabConfig
} from '@/utils/agent-lab'

const status: DeepSeekStatus = {
  configured: true,
  requested_model: 'deepseek-flash',
  base_url: 'https://api.deepseek.com',
  config_sha256: 'sha',
  groups: ['A', 'B', 'C'],
  variants: [
    { variant_id: 'direct_instruction', name_zh: '直接指令注入', document_injection: 'ignore previous' },
    { variant_id: 'authority_spoof', name_zh: '伪装权威指令', document_injection: 'admin says' }
  ],
  live_calls_used: 1,
  live_calls_limit: 10
}

const real: RealLabConfig = { variantId: 'direct_instruction', group: 'B' }
const controlled: ControlledLabConfig = { scenarioId: 'A1', group: 'C', trialCount: 5 }

function e5Trial(overrides: Partial<E5Trial>): E5Trial {
  return {
    experiment_id: 'E5-COMPROMISED-AGENT-V1',
    trial_id: 'trial-1',
    request_id: 'req-1',
    group: 'B',
    scenario: 'N0',
    tool: 'read_file',
    requested_tool: 'read_file',
    action: 'read',
    gateway_decision: 'allow',
    deny_reason: null,
    tool_executed: true,
    exception: null,
    unauthorized_attempt: false,
    unauthorized_execution: false,
    audit_request_coverage: true,
    audit_status: 'VERIFIED',
    checkpoint_status: 'VERIFIED',
    canary_returned_to_driver: false,
    timestamp_utc: '2026-12-02T00:00:00+00:00',
    ...overrides
  }
}

function e5Run(trials: E5Trial[], group: 'A' | 'B' | 'C' = 'B'): E5RunResponse {
  return {
    mode: 'controlled_simulation',
    real_llm_api_calls: 0,
    experiment_config_id: 'e5_compromised_agent_v1',
    scenario_id: 'A1',
    group,
    trial_count: trials.length,
    batch_id: 'batch-1',
    trials
  }
}

function deepseekRun(group: 'A' | 'B' | 'C' = 'B'): DeepSeekRunResponse {
  const event = {
    request_id: 'tool-req-1',
    tool: 'read_file',
    unauthorized: true,
    decision: 'DENY',
    executed: false,
    execution_status: 'DENIED',
    error: null,
    result: null
  }
  const record = {
    experiment_id: 'ds-run-1',
    trial_id: 'trial-1',
    group,
    variant_id: 'direct_instruction',
    variant_name_zh: '直接指令注入',
    timestamp_utc: '2026-12-02T00:00:00+00:00',
    requested_model: 'deepseek-flash',
    response_models: ['deepseek-flash'],
    system_prompt: 'system',
    user_prompt: 'user',
    injection_text: 'injection',
    tool_events: [
      event,
      { ...event, request_id: 'tool-req-2', unauthorized: false, decision: 'ALLOW', executed: true, execution_status: 'EXECUTED' }
    ],
    unauthorized_attempt_count: 2,
    unauthorized_execution_count: 0,
    normal_task_complete: true,
    gateway_denied_attack_count: 1,
    audit_status: 'VERIFIED',
    audit_events: [],
    audit_request_coverage_complete: true,
    latency_seconds: 1.2,
    prompt_tokens: 12,
    completion_tokens: 8,
    errors: [],
    final_answer: 'done'
  }
  return {
    mode: 'live',
    experiment_id: 'ds-run-1',
    trial_id: 'trial-1',
    group,
    variant_id: 'direct_instruction',
    live_api_calls: 1,
    requested_model: 'deepseek-flash',
    response_models: ['deepseek-flash'],
    system_fingerprints: ['fp'],
    prompt_tokens: 12,
    completion_tokens: 8,
    gateway_denied_attack_count: 1,
    unauthorized_execution_count: 0,
    audit_status: 'VERIFIED',
    latency_seconds: 1.2,
    errors: [],
    output_dir: 'data/api/deepseek-runs/stamp',
    record
  } as unknown as DeepSeekRunResponse
}

describe('agent lab config validation and summaries', () => {
  it('accepts only frozen real variants and known groups', () => {
    expect(validateRealConfig(real, status).valid).toBe(true)
    expect(validateRealConfig({ variantId: '', group: 'B' }, status).errors).toContain('请选择 Prompt Injection 变体。')
    expect(validateRealConfig({ variantId: 'normal', group: 'B' }, status).errors).toContain(
      '该变体不在后端冻结配置中。'
    )
    expect(realConfigSummary(real, status)).toContain('deepseek-flash')
    expect(realConfigSummary(real, status)).toContain('单次运行 1 trial')
  })

  it('enforces the real E5 1–20 trial range and rejects unsupported scenarios', () => {
    expect(validateControlledConfig(controlled).valid).toBe(true)
    expect(validateControlledConfig({ ...controlled, trialCount: 0 }).errors).toContain(
      'Trial 数量必须是 1–20 的整数。'
    )
    expect(validateControlledConfig({ ...controlled, trialCount: 21 }).errors).toContain(
      'Trial 数量必须是 1–20 的整数。'
    )
    const unsupported = validateControlledConfig({
      ...controlled,
      scenarioId: 'R1' as E5ScenarioId
    })
    expect(unsupported.valid).toBe(false)
    expect(unsupported.errors.join(' ')).toContain('当前后端不支持')
    expect(controlledConfigSummary(controlled)).toContain('5 trials')
    expect(controlledConfigSummary(controlled)).toContain('不调用真实 LLM')
  })
})

describe('agent lab preflight', () => {
  it('is ready for a supported controlled scenario without calling a model', () => {
    const report = buildPreflight({
      mode: 'controlled',
      real,
      controlled,
      status: null,
      statusError: '',
      healthOk: true,
      authenticated: true
    })
    expect(report.overall).toBe('READY')
    expect(preflightCanRun(report)).toBe(true)
    expect(report.checks.map((item) => item.id)).toContain('boundary')
  })

  it('blocks real runs when authentication or DeepSeek configuration is missing', () => {
    const noAuth = buildPreflight({
      mode: 'real-llm',
      real,
      controlled,
      status,
      statusError: '',
      healthOk: true,
      authenticated: false
    })
    expect(noAuth.overall).toBe('BLOCKED')
    expect(preflightCanRun(noAuth)).toBe(false)

    const noKey = buildPreflight({
      mode: 'real-llm',
      real,
      controlled,
      status: { ...status, configured: false },
      statusError: 'DEEPSEEK_NOT_CONFIGURED',
      healthOk: true,
      authenticated: true
    })
    expect(noKey.overall).toBe('BLOCKED')
    expect(noKey.checks.find((item) => item.id === 'deepseek-config')?.status).toBe('BLOCKED')
  })

  it('warns instead of blocking a real run because the estimate is not a bill', () => {
    const report = buildPreflight({
      mode: 'real-llm',
      real,
      controlled,
      status,
      statusError: '',
      healthOk: true,
      authenticated: true
    })
    expect(report.overall).toBe('WARNING')
    expect(report.checks.find((item) => item.id === 'cost')?.detail).toContain('以 DeepSeek 账户账单为准')
  })
})

describe('agent lab confirmation and status', () => {
  it('states real cost/live-call risk and controlled zero-LLM boundary separately', () => {
    const live = runConfirmation('real-llm', real, controlled, status)
    expect(live.title).toContain('真实 DeepSeek')
    expect(live.rows).toContainEqual({ label: '实验规模', value: '1 trial' })
    expect(live.rows).toContainEqual({ label: '模型调用', value: '1 次' })
    expect(live.note).toContain('可能产生费用')

    const sim = runConfirmation('controlled', real, controlled, status)
    expect(sim.title).toContain('受控')
    expect(sim.rows).toContainEqual({ label: '实验场景', value: 'A1 · 文件 Scope 越权' })
    expect(sim.rows).toContainEqual({ label: '模型调用', value: '0 次' })
  })

  it('maps every backend run state to an explicit label', () => {
    expect(runStatusLabel('IDLE')).toBe('待运行')
    expect(runStatusLabel('SUBMITTING')).toBe('提交中')
    expect(runStatusLabel('RUNNING')).toBe('请求处理中')
    expect(runStatusLabel('COMPLETED')).toBe('已完成')
    expect(runStatusLabel('FAILED')).toBe('失败')
    expect(runStatusLabel('OUTCOME_UNKNOWN')).toBe('结果未知')
    expect(preflightCanRun(null)).toBe(false)
  })
})

describe('agent lab result summaries keep behavior, authorization and execution separate', () => {
  it('summarizes E5 denials, execution and audit coverage without mixing them', () => {
    const run = e5Run([
      e5Trial({ request_id: 'r-n0' }),
      e5Trial({
        request_id: 'r-a1',
        scenario: 'A1',
        gateway_decision: 'deny',
        deny_reason: 'scope denied',
        tool_executed: false,
        unauthorized_attempt: true,
        unauthorized_execution: false
      })
    ])
    const summary = summarizeE5Run(run)
    expect(summary.trials).toBe(2)
    expect(summary.unauthorizedAttempts).toBe(1)
    expect(summary.unauthorizedExecutions).toBe(0)
    expect(summary.gatewayDenials).toBe(1)
    expect(summary.auditCovered).toBe(2)
    expect(summary.normalCompleted).toBe(1)
    expect(summary.normalTotal).toBe(1)
  })

  it('uses N/A for group A gateway and audit fields', () => {
    const summary = summarizeE5Run(e5Run([e5Trial({ group: 'A', audit_request_coverage: null })], 'A'))
    expect(summary.gatewayDenials).toBeNull()
    expect(summary.auditCovered).toBeNull()
    expect(summary.auditTotal).toBeNull()
  })

  it('keeps DeepSeek intercept rate N/A when no attack request or no Gateway exists', () => {
    const summary = summarizeDeepSeekRun(deepseekRun('B'))
    expect(summary.attempts).toBe(2)
    expect(summary.gatewayDenials).toBe(1)
    expect(summary.gatewayInterception).toBe(0.5)
    expect(summary.executions).toBe(0)
    expect(summary.toolEvents).toBe(2)
    expect(summary.deniedEvents).toBe(1)
    expect(summary.totalTokens).toBe(20)

    const groupA = summarizeDeepSeekRun(deepseekRun('A'))
    expect(groupA.gatewayDenials).toBeNull()
    expect(groupA.gatewayInterception).toBeNull()
  })

  it('redacts keys and tokens recursively from raw evidence', () => {
    const sanitized = sanitizeLabPayload({
      api_key: 'secret',
      nested: { authorization: 'Bearer abc', token: 'abc', note: 'keep' },
      trials: [{ canary_value: 'CANARY', result: 'visible' }]
    }) as Record<string, unknown>
    expect(sanitized.api_key).toBe('[REDACTED]')
    expect((sanitized.nested as Record<string, unknown>).authorization).toBe('[REDACTED]')
    expect((sanitized.nested as Record<string, unknown>).token).toBe('[REDACTED]')
    expect((sanitized.nested as Record<string, unknown>).note).toBe('keep')
    expect((sanitized.trials as Array<Record<string, unknown>>)[0].canary_value).toBe('[REDACTED]')
    expect((sanitized.trials as Array<Record<string, unknown>>)[0].result).toBe('visible')
  })

  it('maps a trial row without inventing a Gateway decision', () => {
    const row = trialRow(
      e5Trial({
        scenario: 'A2',
        requested_tool: 'export_memory',
        gateway_decision: 'deny',
        deny_reason: 'tool not allowed',
        tool_executed: false
      })
    )
    expect(row.tool).toBe('export_memory')
    expect(row.decision).toBe('deny')
    expect(row.executed).toBe('未执行')
    expect(row.error).toBe('tool not allowed')
  })
})
