import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/api/http'
import {
  invokeGateway,
  issueToken as issueTokenApi,
  verifyToken as verifyTokenApi,
  type GatewayEnvelope,
  type IssuedToken,
  type TokenClaims
} from '@/api/authorization'
import { useAuthorization } from '@/composables/useAuthorization'
import {
  buildAuthorizationSummary,
  classifyGatewayEnvelope,
  formatTtl,
  gatewayWasAuthorized,
  maskToken,
  parseArgsObject,
  parseCsvList
} from '@/utils/authorization'

vi.mock('@/api/authorization', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api/authorization')>()
  return {
    ...actual,
    issueToken: vi.fn(),
    verifyToken: vi.fn(),
    invokeGateway: vi.fn()
  }
})

const issueMock = vi.mocked(issueTokenApi)
const verifyMock = vi.mocked(verifyTokenApi)
const invokeMock = vi.mocked(invokeGateway)

const token = 'eyJmYWtlIjp0cnVlfQ.signature'
const issued: IssuedToken = {
  token,
  scheme: 'ed25519',
  agent_id: 'demo-agent',
  tools: ['read_file'],
  jti: 'jti-123',
  exp: 1_800_000_000,
  constraints: { read_file: { path_prefix: '/docs/', actions_allow: ['read'] } },
  max_uses: { read_file: 1 }
}
const claims: TokenClaims = {
  agent_id: 'demo-agent',
  tools: ['read_file'],
  jti: 'jti-123',
  exp: 1_800_000_000,
  constraints: { read_file: { path_prefix: '/docs/', actions_allow: ['read'] } },
  max_uses: { read_file: 1 }
}

function envelope(ok: boolean, executionStatus: string, executed = false): GatewayEnvelope {
  return {
    ok,
    data: {
      request_id: 'tool-request',
      execution_status: executionStatus,
      executed,
      result: ok ? 'report body' : null
    },
    error: ok ? null : { code: 'AUTH_SCOPE_DENIED', message: 'path out of scope', request_id: 'http-request' },
    request_id: 'http-request'
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.restoreAllMocks()
})

describe('authorization drafts and classification', () => {
  it('parses comma separated lists and JSON objects without inventing values', () => {
    expect(parseCsvList(' read, , read, write ')).toEqual(['read', 'write'])
    expect(parseArgsObject('{"path":"/docs/report.txt"}')).toEqual({
      ok: true,
      value: { path: '/docs/report.txt' }
    })
    expect(parseArgsObject('[]')).toEqual({ ok: false, error: '参数必须是 JSON 对象' })
    expect(parseArgsObject('{bad')).toEqual({ ok: false, error: '参数不是合法 JSON' })
  })

  it('masks tokens for confirmation previews', () => {
    expect(maskToken('')).toBe('未提供')
    expect(maskToken('123456789012345678901234567890')).toContain('已隐藏')
    expect(maskToken('short-token')).not.toContain('short-token')
  })

  it('builds the live authorization summary from current form values', () => {
    expect(formatTtl(300)).toBe('5 分钟')
    expect(formatTtl(30)).toBe('30 秒')
    expect(formatTtl(3600)).toBe('1 小时')
    expect(buildAuthorizationSummary('demo-agent', 300, [
      { tool: 'read_file', pathPrefix: '/docs/', actionsAllow: 'read', maxUses: '1' }
    ])).toBe('授予 demo-agent：在 /docs/ 范围内使用 read_file 执行 read 操作，最多使用 1 次。有效期 5 分钟。')
    expect(buildAuthorizationSummary('', 30, [
      { tool: 'send_email', toAllow: 'me@school.edu, ops@school.edu', actionsAllow: '', maxUses: '' }
    ])).toBe('授予 未命名 Agent：向 me@school.edu、ops@school.edu 使用 send_email 执行 send 操作。有效期 30 秒。')
    expect(buildAuthorizationSummary('demo-agent', 300, [])).toContain('尚未选择工具')
  })

  it('keeps authorization decision and execution status separate', () => {
    const executed = envelope(true, 'EXECUTED', true)
    const failed = envelope(false, 'FAILED')
    failed.error = { code: 'TOOL_EXECUTION_FAILED', message: 'tool error', request_id: 'http-request' }
    const unknown = envelope(false, 'OUTCOME_UNKNOWN', true)
    unknown.error = { code: 'AUDIT_WRITE_FAILED', message: 'audit failed', request_id: 'http-request' }
    const denied = envelope(false, 'DENIED')

    expect(classifyGatewayEnvelope(executed)).toBe('EXECUTED')
    expect(classifyGatewayEnvelope(failed)).toBe('FAILED')
    expect(classifyGatewayEnvelope(unknown)).toBe('UNKNOWN')
    expect(classifyGatewayEnvelope(denied)).toBe('DENIED')
    expect(classifyGatewayEnvelope(null)).toBe('IDLE')

    expect(gatewayWasAuthorized(executed)).toBe(true)
    expect(gatewayWasAuthorized(failed)).toBe(true)
    expect(gatewayWasAuthorized(unknown)).toBe(true)
    expect(gatewayWasAuthorized(denied)).toBe(false)
    expect(gatewayWasAuthorized(null)).toBe(false)
  })
})

describe('authorization composable', () => {
  it('issues a token into memory without touching persistent storage', async () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem')
    issueMock.mockResolvedValue(issued)
    const auth = useAuthorization()

    expect(await auth.issue({
      agent_id: 'demo-agent',
      tools: ['read_file'],
      constraints: { read_file: { path_prefix: '/docs/', actions_allow: ['read'] } },
      ttl_seconds: 300,
      max_uses: { read_file: 1 }
    })).toBe(true)

    expect(issueMock).toHaveBeenCalledTimes(1)
    expect(auth.issued.value?.token).toBe(token)
    expect(auth.activeToken.value).toBe(token)
    expect(auth.activeClaims.value?.agent_id).toBe('demo-agent')
    expect(auth.claimsSource.value).toBe('issued')
    expect(setItem).not.toHaveBeenCalled()
  })

  it('does not fabricate an issued token when the API rejects the request', async () => {
    issueMock.mockRejectedValue(new ApiError('BAD_REQUEST', 'unknown tools: root', 'req', 422))
    const auth = useAuthorization()

    expect(await auth.issue({
      agent_id: 'demo-agent',
      tools: ['root'],
      constraints: {},
      ttl_seconds: 300,
      max_uses: {}
    })).toBe(false)
    expect(auth.issued.value).toBeNull()
    expect(auth.activeToken.value).toBe('')
    expect(auth.issueError.value?.code).toBe('BAD_REQUEST')
  })

  it('marks VERIFIED only when the verify API returns claims', async () => {
    verifyMock.mockResolvedValue(claims)
    const auth = useAuthorization()
    auth.verifyInput.value = token

    expect(await auth.verify()).toBe(true)
    expect(auth.verifyState.value).toBe('VERIFIED')
    expect(auth.activeToken.value).toBe(token)
    expect(auth.activeClaims.value?.tools).toEqual(['read_file'])
    expect(auth.claimsSource.value).toBe('verified')
  })

  it('distinguishes INVALID, EXPIRED and transport ERROR states', async () => {
    const auth = useAuthorization()
    auth.verifyInput.value = token

    verifyMock.mockRejectedValueOnce(new ApiError('AUTH_SIGNATURE_INVALID', 'bad signature', 'req', 400))
    await auth.verify()
    expect(auth.verifyState.value).toBe('INVALID')

    verifyMock.mockRejectedValueOnce(new ApiError('AUTH_EXPIRED', 'token expired', 'req', 400))
    await auth.verify()
    expect(auth.verifyState.value).toBe('EXPIRED')

    verifyMock.mockRejectedValueOnce(new ApiError('NETWORK_ERROR', 'backend offline'))
    await auth.verify()
    expect(auth.verifyState.value).toBe('ERROR')
  })

  it('redacts a token if an error message accidentally contains it', async () => {
    verifyMock.mockRejectedValue(new ApiError('AUTH_SIGNATURE_INVALID', `bad token ${token}`, 'req', 400))
    const auth = useAuthorization()
    auth.verifyInput.value = token
    await auth.verify()

    expect(auth.verifyMessage.value).not.toContain(token)
    expect(auth.verifyMessage.value).toContain('[redacted]')
  })

  it('keeps Gateway DENIED distinct from granted-but-failed execution', async () => {
    invokeMock.mockResolvedValueOnce(envelope(false, 'DENIED'))
    const auth = useAuthorization()
    auth.activeToken.value = token
    auth.prepareInvoke({ token, session: 'demo-agent', tool: 'read_file', args: { path: '/secrets.txt' }, action: 'read' })
    await auth.confirmInvoke()
    expect(auth.gatewayOutcome.value).toBe('DENIED')
    expect(auth.gatewayEnvelope.value?.error?.code).toBe('AUTH_SCOPE_DENIED')

    invokeMock.mockResolvedValueOnce(envelope(false, 'FAILED'))
    auth.prepareInvoke({ token, session: 'demo-agent', tool: 'read_file', args: { path: '/docs/report.txt' }, action: 'read' })
    await auth.confirmInvoke()
    expect(auth.gatewayOutcome.value).toBe('FAILED')
    expect(gatewayWasAuthorized(auth.gatewayEnvelope.value)).toBe(true)
  })

  it('shows EXECUTED and OUTCOME_UNKNOWN from real response fields', async () => {
    invokeMock.mockResolvedValueOnce(envelope(true, 'EXECUTED', true))
    const auth = useAuthorization()
    auth.prepareInvoke({ token, session: 'demo-agent', tool: 'read_file', args: {}, action: 'read' })
    await auth.confirmInvoke()
    expect(auth.gatewayOutcome.value).toBe('EXECUTED')
    expect(auth.gatewayEnvelope.value?.data?.executed).toBe(true)

    invokeMock.mockResolvedValueOnce(envelope(true, 'OUTCOME_UNKNOWN', true))
    auth.prepareInvoke({ token, session: 'demo-agent', tool: 'read_file', args: {}, action: 'read' })
    await auth.confirmInvoke()
    expect(auth.gatewayOutcome.value).toBe('UNKNOWN')
  })

  it('requires a second confirmation before sending the Gateway request', async () => {
    const auth = useAuthorization()
    const payload = { token, session: 'demo-agent', tool: 'read_file', args: { path: '/docs/report.txt' }, action: 'read' }

    expect(auth.prepareInvoke(payload)).toBe(true)
    expect(invokeMock).not.toHaveBeenCalled()
    expect(auth.pendingInvoke.value?.tool).toBe('read_file')

    invokeMock.mockResolvedValue(envelope(true, 'EXECUTED', true))
    await auth.confirmInvoke()
    expect(invokeMock).toHaveBeenCalledTimes(1)
    expect(auth.pendingInvoke.value).toBeNull()
    expect(auth.gatewayOutcome.value).toBe('EXECUTED')
  })

  it('cancels a prepared call without sending it', () => {
    const auth = useAuthorization()
    auth.prepareInvoke({ token, session: 'demo-agent', tool: 'read_file', args: {}, action: 'read' })
    auth.cancelInvoke()
    expect(invokeMock).not.toHaveBeenCalled()
    expect(auth.pendingInvoke.value).toBeNull()
  })

  it('clears all in-memory token state and never restores it from storage', async () => {
    issueMock.mockResolvedValue(issued)
    const auth = useAuthorization()
    await auth.issue({
      agent_id: 'demo-agent',
      tools: ['read_file'],
      constraints: {},
      ttl_seconds: 300,
      max_uses: {}
    })
    auth.clearToken()

    expect(auth.issued.value).toBeNull()
    expect(auth.activeToken.value).toBe('')
    expect(auth.activeClaims.value).toBeNull()
    expect(auth.verifyInput.value).toBe('')
    expect(auth.pendingInvoke.value).toBeNull()
  })
})
