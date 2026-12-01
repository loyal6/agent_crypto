import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import type { HealthInfo, SystemInfo } from '@/api/types'

const mocks = vi.hoisted(() => ({
  fetchHealth: vi.fn(),
  fetchSystemInfo: vi.fn()
}))

vi.mock('@/api/system', () => ({
  fetchHealth: mocks.fetchHealth,
  fetchSystemInfo: mocks.fetchSystemInfo
}))

import { useAuthStore } from '@/stores/auth'
import { apiBaseUrl, authToken, normalizeBase } from '@/api/session'
import { ApiError } from '@/api/http'

const health: HealthInfo = {
  status: 'ok', service: 'agent-security-lab', version: '0.2.0', uptime_seconds: 12
}

const system = {
  python: '3.13.15', platform: 'win32', git_commit: 'b8d3548', profile: 'local-single-process',
  bind: '127.0.0.1', data_dir: 'data', results_dir: 'results', local_token_file: null,
  audit: { log_id: 'x', entries: 3, status: 'VERIFIED', database: 'x.sqlite3' },
  deepseek: {
    configured: false, requested_model: 'deepseek-flash', base_url: 'https://api.deepseek.com',
    config_sha256: 'abc', groups: ['A', 'B', 'C'], variants: [],
    live_calls_used: 0, live_calls_limit: 10
  }
} as SystemInfo

beforeEach(() => {
  setActivePinia(createPinia())
  mocks.fetchHealth.mockReset()
  mocks.fetchSystemInfo.mockReset()
})

describe('session helpers', () => {
  it('normalizes trailing slashes', () => {
    expect(normalizeBase('http://127.0.0.1:8000///')).toBe('http://127.0.0.1:8000')
  })
})

describe('auth store', () => {
  it('keeps the bearer token in memory after a successful connect', async () => {
    mocks.fetchHealth.mockResolvedValue(health)
    mocks.fetchSystemInfo.mockResolvedValue(system)
    const store = useAuthStore()
    await store.connect('http://127.0.0.1:8000/', 'token-123')
    expect(authToken.value).toBe('token-123')
    expect(apiBaseUrl.value).toBe('http://127.0.0.1:8000')
    expect(store.connected).toBe(true)
    expect(store.system?.git_commit).toBe('b8d3548')
  })

  it('clears the token when the backend rejects it', async () => {
    mocks.fetchHealth.mockResolvedValue(health)
    mocks.fetchSystemInfo.mockRejectedValue(new ApiError('LOCAL_AUTH_INVALID', 'bad token'))
    const store = useAuthStore()
    await expect(store.connect('http://127.0.0.1:8000', 'bad')).rejects.toBeInstanceOf(ApiError)
    expect(authToken.value).toBe('')
    expect(store.connected).toBe(false)
    expect(store.error).toBe('bad token')
  })

  it('logout clears runtime state', async () => {
    mocks.fetchHealth.mockResolvedValue(health)
    mocks.fetchSystemInfo.mockResolvedValue(system)
    const store = useAuthStore()
    await store.connect('http://127.0.0.1:8000', 'token-123')
    store.logout()
    expect(authToken.value).toBe('')
    expect(store.system).toBeNull()
  })
})

