import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import type {
  AuditCheckpoint,
  AuditEvent,
  AuditEventsPage,
  AuditVerifyResult,
  ExperimentSummary,
  HealthInfo,
  SystemInfo
} from '@/api/types'
import { ApiError } from '@/api/http'

const mocks = vi.hoisted(() => ({
  fetchHealth: vi.fn(),
  fetchSystemInfo: vi.fn(),
  fetchAuditEvents: vi.fn(),
  fetchCheckpoints: vi.fn(),
  verifyAudit: vi.fn(),
  sealAuditCheckpoint: vi.fn(),
  fetchExperiments: vi.fn()
}))

vi.mock('@/api/system', () => ({
  fetchHealth: mocks.fetchHealth,
  fetchSystemInfo: mocks.fetchSystemInfo
}))
vi.mock('@/api/audit', () => ({
  fetchAuditEvents: mocks.fetchAuditEvents,
  fetchCheckpoints: mocks.fetchCheckpoints,
  verifyAudit: mocks.verifyAudit,
  sealAuditCheckpoint: mocks.sealAuditCheckpoint
}))
vi.mock('@/api/experiments', () => ({
  fetchExperiments: mocks.fetchExperiments
}))

import { useDashboardStore } from '@/stores/dashboard'

const health: HealthInfo = { status: 'ok', service: 'asl', version: '0.2.0', uptime_seconds: 42 }
const system = {
  python: '3.13.15', platform: 'win32', git_commit: '90c5a85abcdef', profile: 'local-single-process',
  bind: '127.0.0.1', data_dir: 'data', results_dir: 'results', local_token_file: null,
  audit: { log_id: 'x', entries: 12, status: 'VERIFIED', database: 'x.sqlite3' },
  deepseek: {
    configured: false, requested_model: 'deepseek', base_url: 'https://api.deepseek.com',
    config_sha256: 'sha', groups: [], variants: [], live_calls_used: 0, live_calls_limit: 10
  }
} as SystemInfo

function event(patch: Partial<AuditEvent>): AuditEvent {
  return {
    seq: 1, log_id: 'log', request_id: 'req', jti: null, agent_id: 'agent', tool: 'read_file',
    action: 'read', scope: null, requested_at: 1_700_000_000, validation_result: 'OK',
    execution_status: 'EXECUTED', decision: 'allow', reason: null,
    args_digest: 'a', token_fingerprint: 'b', prev_hash: 'c', current_hash: 'd',
    ...patch
  }
}

const page: AuditEventsPage = {
  total: 2,
  limit: 200,
  offset: 0,
  log_id: 'log',
  events: [
    event({ seq: 1, request_id: 'tool-1', execution_status: 'PENDING' }),
    event({ seq: 2, request_id: 'tool-1', execution_status: 'EXECUTED' }),
    event({ seq: 3, request_id: 'tool-2', execution_status: 'DENIED', decision: 'deny', reason: 'nonce replay' })
  ]
}

const checkpoints: AuditCheckpoint[] = [{
  checkpoint_id: 'cp-1', start: 0, end: 3, count: 3, root: 'r', head: 'h',
  created_at: 1_700_000_100, sig_alg: 'Ed25519', key_id: 'k', sig: 's'
}]
const verify: AuditVerifyResult = {
  ok: true, status: 'VERIFIED', index: null, reason: 'ok', covered_end: 3, total: 3, checkpoint_id: 'cp-1'
}
const experiments: ExperimentSummary[] = [{
  experiment_id: 'E5-001', kind: 'controlled_simulation', title: 'E5', stage: 'E5',
  completed_trials: 60, model: null, git_commit: 'abc', created_utc: '2026-01-01T00:00:00Z'
}]

function resolveAll(): void {
  mocks.fetchHealth.mockResolvedValue(health)
  mocks.fetchSystemInfo.mockResolvedValue(system)
  mocks.fetchAuditEvents.mockResolvedValue(page)
  mocks.fetchCheckpoints.mockResolvedValue({ checkpoints })
  mocks.verifyAudit.mockResolvedValue(verify)
  mocks.fetchExperiments.mockResolvedValue({ experiments })
}

beforeEach(() => {
  setActivePinia(createPinia())
  Object.values(mocks).forEach((mock) => mock.mockReset())
  resolveAll()
})

describe('dashboard store', () => {
  it('loads system status and computes deduplicated metrics', async () => {
    const store = useDashboardStore()
    await store.load()

    expect(store.health?.status).toBe('ok')
    expect(store.system?.git_commit).toBe('90c5a85abcdef')
    expect(store.metrics.requestCount).toBe(2)
    expect(store.metrics.executedCount).toBe(1)
    expect(store.metrics.deniedCount).toBe(1)
    expect(store.metrics.replayBlocked).toBe(1)
    expect(store.metrics.otherDenied).toBe(0)
    expect(store.flow?.gateway).toBe('deny')
    expect(store.verification?.status).toBe('VERIFIED')
    expect(store.failures).toEqual([])
    expect(store.loading).toBe(false)
    expect(store.lastUpdated).toBeInstanceOf(Date)
  })

  it('deduplicates concurrent loads into one round of requests', async () => {
    const store = useDashboardStore()
    await Promise.all([store.load(), store.load(), store.load()])

    expect(mocks.fetchHealth).toHaveBeenCalledTimes(1)
    expect(mocks.fetchAuditEvents).toHaveBeenCalledTimes(1)
    expect(mocks.fetchExperiments).toHaveBeenCalledTimes(1)
  })

  it('keeps the rest of the page alive when one endpoint fails', async () => {
    mocks.verifyAudit.mockRejectedValue(new ApiError('AUDIT_UNAVAILABLE', 'audit store offline'))
    const store = useDashboardStore()
    await store.load()

    expect(store.health?.status).toBe('ok')
    expect(store.failures[0]).toContain('audit/verify')
    expect(store.failures[0]).toContain('AUDIT_UNAVAILABLE')
    expect(store.loading).toBe(false)
  })

  it('seals the tail and re-reads the backend verification', async () => {
    mocks.sealAuditCheckpoint.mockResolvedValue({
      checkpoint: null, status: 'VERIFIED', covered_end: 3, total: 3
    })
    const store = useDashboardStore()
    await store.load()
    const result = await store.sealTail()

    expect(result.status).toBe('VERIFIED')
    expect(mocks.sealAuditCheckpoint).toHaveBeenCalledTimes(1)
    expect(mocks.verifyAudit).toHaveBeenCalledTimes(2)
    expect(store.sealing).toBe(false)
  })

  it('excludes index-only empty API batches from recent experiments', async () => {
    mocks.fetchExperiments.mockResolvedValue({
      experiments: [
        ...experiments,
        {
          experiment_id: 'e5api-empty', kind: 'controlled_simulation_api', title: 'empty',
          stage: 'api', completed_trials: 0, model: null, git_commit: null,
          created_utc: '2026-01-02T00:00:00Z'
        }
      ]
    })
    const store = useDashboardStore()
    await store.load()

    expect(store.recentExperiments.map((item) => item.experiment_id)).toEqual(['E5-001'])
  })

  it('records an empty window without inventing statistics', async () => {
    mocks.fetchAuditEvents.mockResolvedValue({ ...page, total: 0, events: [] })
    const store = useDashboardStore()
    await store.load()

    expect(store.events).toEqual([])
    expect(store.metrics.requestCount).toBe(0)
    expect(store.distribution).toEqual([])
    expect(store.timeline).toEqual([])
  })

  it('refreshes with new events after a second load', async () => {
    const store = useDashboardStore()
    await store.load()
    mocks.fetchAuditEvents.mockResolvedValue({ ...page, total: 3, events: [...page.events, event({ seq: 4, request_id: 'tool-3' })] })
    await store.load()

    expect(store.metrics.requestCount).toBe(3)
    expect(mocks.fetchAuditEvents).toHaveBeenCalledTimes(2)
  })
})
