import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn()
}))

vi.mock('@/api/http', () => ({
  get: mocks.get,
  post: mocks.post
}))

import {
  fetchAuditCheckpoints,
  fetchAuditEvents,
  fetchCheckpoints,
  fetchMerkleProof,
  verifyAudit
} from '@/api/audit'

beforeEach(() => {
  mocks.get.mockReset()
  mocks.post.mockReset()
})

describe('audit API service', () => {
  it('passes only supported event filters to the real audit endpoint', async () => {
    mocks.get.mockResolvedValue({ total: 0, limit: 200, offset: 0, log_id: 'log', events: [] })
    await fetchAuditEvents({ request_id: 'req', tool: 'read_file', decision: 'deny', limit: 200, offset: 0 })
    expect(mocks.get).toHaveBeenCalledWith('/api/audit/events', {
      request_id: 'req',
      tool: 'read_file',
      decision: 'deny',
      limit: 200,
      offset: 0
    })
  })

  it('keeps the dashboard fetchCheckpoints name as an alias', async () => {
    mocks.get.mockResolvedValue({ count: 0, checkpoints: [] })
    await fetchCheckpoints()
    expect(mocks.get).toHaveBeenCalledWith('/api/audit/checkpoints')
    await fetchAuditCheckpoints()
    expect(mocks.get).toHaveBeenCalledTimes(2)
  })

  it('verifies the whole log or a specific checkpoint without a write', async () => {
    mocks.post.mockResolvedValue({})
    await verifyAudit()
    expect(mocks.post).toHaveBeenCalledWith('/api/audit/verify', {})
    await verifyAudit('cp-1')
    expect(mocks.post).toHaveBeenLastCalledWith('/api/audit/verify', { checkpoint_id: 'cp-1' })
  })

  it('uses checkpoint-relative leaf_index and encodes the checkpoint id', async () => {
    mocks.get.mockResolvedValue({})
    await fetchMerkleProof('cp/1', 5)
    expect(mocks.get).toHaveBeenCalledWith('/api/audit/checkpoints/cp%2F1/merkle', { leaf_index: 5 })
  })
})
