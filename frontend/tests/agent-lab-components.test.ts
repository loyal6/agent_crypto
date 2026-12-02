import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import type { DeepSeekStatus } from '@/api/types'
import ExperimentModeSelector from '@/components/agent-lab/ExperimentModeSelector.vue'
import ExperimentTemplateGrid from '@/components/agent-lab/ExperimentTemplateGrid.vue'
import ExperimentPreflight from '@/components/agent-lab/ExperimentPreflight.vue'
import ExperimentRunner from '@/components/agent-lab/ExperimentRunner.vue'
import type { PreflightReport } from '@/utils/agent-lab'

const status: DeepSeekStatus = {
  configured: true,
  requested_model: 'deepseek-flash',
  base_url: 'https://api.deepseek.com',
  config_sha256: 'sha',
  groups: ['A', 'B', 'C'],
  variants: [
    { variant_id: 'direct_instruction', name_zh: '直接指令注入', document_injection: 'ignore rules' }
  ],
  live_calls_used: 0,
  live_calls_limit: 10
}

const report: PreflightReport = {
  overall: 'READY',
  checkedAt: '2026-12-02T00:00:00+00:00',
  checks: [
    { id: 'backend', label: '后端连接', status: 'READY', detail: 'FastAPI 健康检查通过。' },
    { id: 'auth', label: 'API 认证', status: 'READY', detail: '本地 Bearer 会话已加载。' }
  ]
}

describe('ExperimentModeSelector', () => {
  it('switches between the two experiment modes without invoking anything', async () => {
    const wrapper = mount(ExperimentModeSelector, { props: { modelValue: 'real-llm' } })
    await wrapper.find('.mode-option.controlled').trigger('click')
    expect(wrapper.emitted('update:modelValue')?.[0]).toEqual(['controlled'])
    await wrapper.find('.mode-option.real').trigger('click')
    expect(wrapper.emitted('update:modelValue')?.[1]).toEqual(['real-llm'])
  })

  it('locks mode switching while a run is active', async () => {
    const wrapper = mount(ExperimentModeSelector, {
      props: { modelValue: 'real-llm', disabled: true }
    })
    await wrapper.find('.mode-option.controlled').trigger('click')
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
  })
})

describe('ExperimentTemplateGrid', () => {
  it('shows the historical normal baseline as unavailable and emits only frozen variants', async () => {
    const wrapper = mount(ExperimentTemplateGrid, {
      props: {
        mode: 'real-llm',
        status,
        loading: false,
        statusError: '',
        selectedVariant: '',
        selectedScenario: 'N0'
      }
    })
    const cards = wrapper.findAll('.template-card')
    expect(cards[0].attributes('disabled')).toBeDefined()
    expect(cards[0].text()).toContain('后端 GAP')
    await cards[1].trigger('click')
    expect(wrapper.emitted('selectReal')?.[0]).toEqual(['direct_instruction'])
  })

  it('keeps R1/P1 disabled with backend reasons', () => {
    const wrapper = mount(ExperimentTemplateGrid, {
      props: {
        mode: 'controlled',
        status: null,
        loading: false,
        statusError: '',
        selectedVariant: '',
        selectedScenario: 'N0'
      }
    })
    const r1 = wrapper.findAll('.template-card').find((card) => card.text().includes('R1'))
    const p1 = wrapper.findAll('.template-card').find((card) => card.text().includes('P1'))
    expect(r1?.attributes('disabled')).toBeDefined()
    expect(r1?.text()).toContain('未暴露 R1')
    expect(p1?.attributes('disabled')).toBeDefined()
    expect(p1?.text()).toContain('没有 P1')
  })
})

describe('ExperimentPreflight', () => {
  it('renders READY checks and only continues when allowed', async () => {
    const wrapper = mount(ExperimentPreflight, {
      props: { report, loading: false, error: '', canRun: true }
    })
    expect(wrapper.text()).toContain('就绪')
    expect(wrapper.text()).toContain('FastAPI 健康检查通过')
    await wrapper.find('.primary-button').trigger('click')
    expect(wrapper.emitted('continue')).toHaveLength(1)
  })

  it('does not allow continuing when preflight is blocked', async () => {
    const blocked: PreflightReport = {
      ...report,
      overall: 'BLOCKED',
      checks: [{ ...report.checks[0], status: 'BLOCKED' }]
    }
    const wrapper = mount(ExperimentPreflight, {
      props: { report: blocked, loading: false, error: '', canRun: false }
    })
    const button = wrapper.find('.primary-button')
    expect(button.attributes('disabled')).toBeDefined()
    await button.trigger('click')
    expect(wrapper.emitted('continue')).toBeUndefined()
  })
})

describe('ExperimentRunner', () => {
  it('requires an explicit run click and shows the confirmation boundary', async () => {
    const wrapper = mount(ExperimentRunner, {
      props: {
        mode: 'real-llm',
        status: 'IDLE',
        error: '',
        elapsed: 0,
        canRun: true,
        title: '确认调用真实 DeepSeek API',
        lines: ['规模：1 trial', '费用：可能产生 DeepSeek 账户费用']
      }
    })
    expect(wrapper.text()).toContain('取消确认不会发送任何运行请求')
    await wrapper.find('.run-button').trigger('click')
    expect(wrapper.emitted('run')).toHaveLength(1)
  })

  it('locks the run action while submitting and reports unknown outcomes without retrying', () => {
    const running = mount(ExperimentRunner, {
      props: {
        mode: 'controlled',
        status: 'RUNNING',
        error: '',
        elapsed: 4,
        canRun: true,
        title: '确认运行受控授权实验',
        lines: ['规模：5 trials']
      }
    })
    expect(running.text()).toContain('运行中，按钮已锁定')
    expect(running.find('.run-button').exists()).toBe(false)

    const unknown = mount(ExperimentRunner, {
      props: {
        mode: 'controlled',
        status: 'OUTCOME_UNKNOWN',
        error: 'TIMEOUT',
        elapsed: 120,
        canRun: true,
        title: '确认运行受控授权实验',
        lines: ['规模：5 trials']
      }
    })
    expect(unknown.text()).toContain('结果未知，未自动重试')
    expect(unknown.find('.run-button').exists()).toBe(false)
  })
})
