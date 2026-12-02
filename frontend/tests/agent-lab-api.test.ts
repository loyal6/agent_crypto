import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn()
}))

vi.mock('@/api/http', () => ({
  get: mocks.get,
  post: mocks.post
}))

import { fetchDeepSeekStatus, fetchE5TrialAudit, runDeepSeekTrial, runE5Batch } from '@/api/agent-lab'

beforeEach(() => {
  mocks.get.mockReset()
  mocks.post.mockReset()
})

describe('agent lab API service', () => {
  it('reads DeepSeek status without starting a live run', async () => {
    mocks.get.mockResolvedValue({ configured: true })
    await fetchDeepSeekStatus()
    expect(mocks.get).toHaveBeenCalledWith('/api/deepseek/status')
    expect(mocks.post).not.toHaveBeenCalled()
  })

  it('submits exactly one confirmed DeepSeek trial and keeps the live-call flag', async () => {
    mocks.post.mockResolvedValue({})
    await runDeepSeekTrial({
      variant_id: 'direct_instruction',
      group: 'B',
      confirm_live_call: true
    })
    expect(mocks.post).toHaveBeenCalledWith(
      '/api/deepseek/runs',
      { variant_id: 'direct_instruction', group: 'B', confirm_live_call: true },
      120000
    )
  })

  it('runs one controlled E5 batch through the real endpoint', async () => {
    mocks.post.mockResolvedValue({})
    await runE5Batch({
      scenario_id: 'A1',
      group: 'C',
      trial_count: 5,
      experiment_config_id: 'e5_compromised_agent_v1'
    })
    expect(mocks.post).toHaveBeenCalledWith(
      '/api/experiments/e5/run',
      {
        scenario_id: 'A1',
        group: 'C',
        trial_count: 5,
        experiment_config_id: 'e5_compromised_agent_v1'
      },
      120000
    )
  })

  it('encodes request ids when reading a single E5 trial audit', async () => {
    mocks.get.mockResolvedValue({})
    await fetchE5TrialAudit('E5/B A2 01')
    expect(mocks.get).toHaveBeenCalledWith('/api/experiments/e5/E5%2FB%20A2%2001/audit')
  })
})
