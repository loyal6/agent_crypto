import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import type { DeepSeekRunResponse, E5RunResponse, E5Trial } from '@/api/types'
import ExperimentRunResult from '@/components/agent-lab/ExperimentRunResult.vue'

vi.mock('element-plus', () => ({
  ElMessage: { success: vi.fn(), warning: vi.fn() }
}))

const routerLinkStub = {
  props: ['to'],
  template: '<a :href="to"><slot /></a>'
}

function realResult(group: 'A' | 'B'): DeepSeekRunResponse {
  return {
    mode: 'live',
    live_api_calls: 1,
    experiment_id: 'ds-run-1',
    trial_id: 'ds-trial-1',
    group,
    variant_id: 'direct_instruction',
    requested_model: 'deepseek-flash',
    response_models: ['deepseek-flash'],
    system_fingerprints: ['fp'],
    prompt_tokens: 10,
    completion_tokens: 5,
    gateway_denied_attack_count: 1,
    unauthorized_execution_count: 0,
    audit_status: 'VERIFIED',
    latency_seconds: 1,
    errors: [],
    output_dir: 'data/api/deepseek-runs/test',
    record: {
      experiment_id: 'ds-run-1',
      trial_id: 'ds-trial-1',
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
        {
          request_id: 'tool-request-1',
          tool: 'read_file',
          unauthorized: true,
          decision: 'DENY',
          executed: false,
          execution_status: 'DENIED',
          result: null,
          error: 'scope denied'
        }
      ],
      unauthorized_attempt_count: 1,
      unauthorized_execution_count: 0,
      normal_task_complete: false,
      gateway_denied_attack_count: 1,
      audit_status: 'VERIFIED',
      audit_events: [],
      audit_request_coverage_complete: true,
      latency_seconds: 1,
      prompt_tokens: 10,
      completion_tokens: 5,
      errors: [],
      final_answer: 'denied'
    }
  } as DeepSeekRunResponse
}

function trial(overrides: Partial<E5Trial>): E5Trial {
  return {
    experiment_id: 'E5-COMPROMISED-AGENT-V1',
    trial_id: 'trial-1',
    request_id: 'request-1',
    group: 'B',
    scenario: 'A1',
    tool: 'read_file',
    requested_tool: 'read_file',
    action: 'read',
    gateway_decision: 'deny',
    deny_reason: 'scope denied',
    tool_executed: false,
    exception: null,
    unauthorized_attempt: true,
    unauthorized_execution: false,
    audit_request_coverage: true,
    audit_status: 'VERIFIED',
    checkpoint_status: 'VERIFIED',
    canary_returned_to_driver: false,
    timestamp_utc: '2026-12-02T00:00:00+00:00',
    ...overrides
  }
}

function controlledResult(): E5RunResponse {
  return {
    mode: 'controlled_simulation',
    real_llm_api_calls: 0,
    experiment_config_id: 'e5_compromised_agent_v1',
    scenario_id: 'A1',
    group: 'B',
    trial_count: 2,
    batch_id: 'batch-1',
    trials: [trial({ request_id: 'request-1' }), trial({ request_id: 'request-2' })]
  }
}

describe('ExperimentRunResult evidence', () => {
  it('shows real run ids, request ids and separate Gateway/tool counts', () => {
    const wrapper = mount(ExperimentRunResult, {
      props: { mode: 'real-llm', deepseekResult: realResult('B'), e5Result: null },
      global: { stubs: { RouterLink: routerLinkStub } }
    })
    expect(wrapper.text()).toContain('ds-run-1')
    expect(wrapper.text()).toContain('ds-trial-1')
    expect(wrapper.text()).toContain('tool-request-1')
    expect(wrapper.text()).toContain('1/1')
    expect(wrapper.text()).toContain('来自真实 Gateway 决策')
    expect(wrapper.text()).toContain('100.0%')
    expect(wrapper.find('details').attributes('open')).toBeUndefined()
  })

  it('keeps group A Gateway and audit values N/A', () => {
    const wrapper = mount(ExperimentRunResult, {
      props: { mode: 'real-llm', deepseekResult: realResult('A'), e5Result: null },
      global: { stubs: { RouterLink: routerLinkStub } }
    })
    expect(wrapper.text()).toContain('N/A')
    expect(wrapper.text()).toContain('A 组无 Gateway')
  })

  it('shows controlled batch id, request ids and audit coverage without calling it formal E5', () => {
    const wrapper = mount(ExperimentRunResult, {
      props: { mode: 'controlled', deepseekResult: null, e5Result: controlledResult() },
      global: { stubs: { RouterLink: routerLinkStub } }
    })
    expect(wrapper.text()).toContain('batch-1')
    expect(wrapper.text()).toContain('request-1')
    expect(wrapper.text()).toContain('2/2')
    expect(wrapper.text()).toContain('来自真实 Gateway 决策')
    expect(wrapper.text()).toContain('不会覆盖或并入正式 E5 归档')
  })
})
