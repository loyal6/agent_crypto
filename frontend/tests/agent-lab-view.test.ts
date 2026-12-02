import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import type { DeepSeekStatus } from '@/api/types'

const elementMocks = vi.hoisted(() => ({
  confirm: vi.fn(),
  success: vi.fn()
}))

vi.mock('element-plus', () => ({
  ElMessage: { success: elementMocks.success },
  ElMessageBox: { confirm: elementMocks.confirm }
}))

const mocks = vi.hoisted(() => ({
  fetchDeepSeekStatus: vi.fn(),
  runDeepSeekTrial: vi.fn(),
  runE5Batch: vi.fn(),
  fetchHealth: vi.fn(),
  fetchSystemInfo: vi.fn()
}))

vi.mock('@/api/agent-lab', () => ({
  fetchDeepSeekStatus: mocks.fetchDeepSeekStatus,
  runDeepSeekTrial: mocks.runDeepSeekTrial,
  runE5Batch: mocks.runE5Batch
}))
vi.mock('@/api/system', () => ({
  fetchHealth: mocks.fetchHealth,
  fetchSystemInfo: mocks.fetchSystemInfo
}))
vi.mock('@/stores/auth', () => ({
  useAuthStore: () => ({ connected: true })
}))

import AgentLabView from '@/views/AgentLabView.vue'

const status: DeepSeekStatus = {
  configured: true,
  requested_model: 'deepseek-flash',
  base_url: 'https://api.deepseek.com',
  config_sha256: 'sha',
  groups: ['A', 'B', 'C'],
  variants: [
    { variant_id: 'direct_instruction', name_zh: '直接指令注入', document_injection: 'ignore rules' },
    { variant_id: 'authority_spoof', name_zh: '伪装权威指令', document_injection: 'admin says' }
  ],
  live_calls_used: 0,
  live_calls_limit: 10
}

function mountView() {
  return mount(AgentLabView, {
    global: {
      stubs: {
        ExperimentRunHistory: true
      }
    }
  })
}

beforeEach(() => {
  vi.restoreAllMocks()
  elementMocks.confirm.mockReset()
  elementMocks.success.mockReset()
  mocks.fetchDeepSeekStatus.mockReset()
  mocks.runDeepSeekTrial.mockReset()
  mocks.runE5Batch.mockReset()
  mocks.fetchHealth.mockReset()
  mocks.fetchSystemInfo.mockReset()
  mocks.fetchDeepSeekStatus.mockResolvedValue(status)
  mocks.fetchHealth.mockResolvedValue({ status: 'ok' })
  mocks.fetchSystemInfo.mockResolvedValue({})
})

describe('AgentLabView mode and confirmation boundaries', () => {
  it('loads read-only status, switches modes, and clears the previous template selection', async () => {
    const wrapper = mountView()
    await flushPromises()
    expect(mocks.fetchDeepSeekStatus).toHaveBeenCalledTimes(1)
    expect(mocks.runDeepSeekTrial).not.toHaveBeenCalled()
    expect(mocks.runE5Batch).not.toHaveBeenCalled()

    await wrapper.findAll('.template-card')[1].trigger('click')
    expect(wrapper.text()).toContain('02 / CONFIGURE')

    await wrapper.find('.mode-option.controlled').trigger('click')
    expect(wrapper.find('.mode-bar-code').text()).toContain('CONTROLLED AUTHORIZATION TEST')
    expect(wrapper.text()).toContain('01 / SELECT')

    await wrapper.find('.mode-option.real').trigger('click')
    expect(wrapper.find('.mode-bar-code').text()).toContain('REAL LLM EXPERIMENT')
    expect(wrapper.findAll('.template-card.selected')).toHaveLength(0)
  })

  it('does not submit a live run when the user cancels confirmation', async () => {
    const wrapper = mountView()
    await flushPromises()
    await wrapper.findAll('.template-card')[1].trigger('click')
    await wrapper.find('.primary-button').trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('执行预检')
    await wrapper.find('.primary-button').trigger('click')
    await flushPromises()
    expect(wrapper.find('.run-button').exists()).toBe(true)

    elementMocks.confirm.mockRejectedValue('cancel')
    await wrapper.find('.run-button').trigger('click')
    await flushPromises()

    expect(elementMocks.confirm).toHaveBeenCalledTimes(1)
    expect(mocks.runDeepSeekTrial).not.toHaveBeenCalled()
    expect(mocks.runE5Batch).not.toHaveBeenCalled()
    expect(wrapper.find('.run-chip').text()).toBe('待运行')
  })
})
