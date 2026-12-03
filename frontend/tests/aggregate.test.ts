import { describe, expect, it } from 'vitest'
import type { AuditEvent } from '@/api/types'
import {
  authorizationStats,
  classifyDeny,
  computeMetrics,
  eventStage,
  eventStageLabel,
  groupByRequest,
  latestRequestFlow,
  statusDistribution,
  timelineBuckets
} from '@/utils/aggregate'

let seq = 0

function event(patch: Partial<AuditEvent> = {}): AuditEvent {
  seq += 1
  return {
    seq,
    log_id: 'log',
    request_id: 'req-1',
    jti: 'jti',
    agent_id: 'agent-a',
    tool: 'read_file',
    action: 'read',
    scope: null,
    requested_at: 1_700_000_000,
    validation_result: 'PENDING',
    execution_status: 'PENDING',
    decision: 'allow',
    reason: null,
    args_digest: 'a'.repeat(64),
    token_fingerprint: 'b'.repeat(64),
    prev_hash: 'c'.repeat(64),
    current_hash: 'd'.repeat(64),
    ...patch
  }
}

describe('classifyDeny', () => {
  it('maps gateway rejection reasons onto classes', () => {
    expect(classifyDeny('nonce replay')).toBe('replay')
    expect(classifyDeny('max_uses exceeded (replay)')).toBe('replay')
    expect(classifyDeny('path out of scope')).toBe('scope')
    expect(classifyDeny('action not allowed')).toBe('action')
    expect(classifyDeny('tool not allowed')).toBe('tool')
    expect(classifyDeny('recipient not allowed')).toBe('scope')
    expect(classifyDeny('token expired')).toBe('expired')
    expect(classifyDeny('audit unavailable')).toBe('audit')
    expect(classifyDeny(null)).toBe('other')
  })
})

describe('event stage and authorization decisions', () => {
  it('maps the four lifecycle statuses without rewriting raw values', () => {
    expect(eventStage(event({ execution_status: 'PENDING' }))).toBe('PENDING')
    expect(eventStage(event({ execution_status: 'ALLOWED' }))).toBe('ALLOWED')
    expect(eventStage(event({ execution_status: 'EXECUTED' }))).toBe('EXECUTED')
    expect(eventStage(event({ execution_status: 'DENIED' }))).toBe('DENIED')
    expect(eventStageLabel(event({ execution_status: 'PENDING' }))).toBe('授权处理中')
    expect(eventStageLabel(event({ execution_status: 'ALLOWED' }))).toBe('授权通过')
    expect(eventStageLabel(event({ execution_status: 'EXECUTED' }))).toBe('执行完成')
    expect(eventStageLabel(event({ execution_status: 'DENIED' }))).toBe('授权拒绝')
  })

  it('counts only true allow/deny decisions in the authorization view', () => {
    const stats = authorizationStats([
      event({ decision: 'pending', execution_status: 'PENDING' }),
      event({ decision: 'allow', execution_status: 'ALLOWED' }),
      event({ decision: 'result', execution_status: 'EXECUTED' }),
      event({ decision: 'deny', execution_status: 'DENIED' })
    ])
    expect(stats).toEqual({ allowed: 1, denied: 1, pending: 1, results: 1 })
  })

  it('does not turn lifecycle events into authorization decisions', () => {
    const stats = authorizationStats([
      event({ request_id: 'req-1', decision: 'pending', execution_status: 'PENDING' }),
      event({ request_id: 'req-1', decision: 'allow', execution_status: 'ALLOWED' }),
      event({ request_id: 'req-1', decision: 'result', execution_status: 'EXECUTED' })
    ])
    expect(stats.allowed).toBe(1)
    expect(stats.denied).toBe(0)
    expect(stats.pending).toBe(1)
    expect(stats.results).toBe(1)
  })
})

describe('request_id deduplication', () => {
  it('groups several lifecycle events under one tool-call request id', () => {
    const events = [
      event({ request_id: 'req-1', execution_status: 'PENDING' }),
      event({ request_id: 'req-1', execution_status: 'EXECUTED' }),
      event({ request_id: 'req-2', execution_status: 'DENIED', decision: 'deny', reason: 'path out of scope' })
    ]
    expect(groupByRequest(events).size).toBe(2)
    expect(computeMetrics(events)).toMatchObject({
      requestCount: 2,
      executedCount: 1,
      deniedCount: 1,
      unauthorizedBlocked: 1,
      replayBlocked: 0,
      signatureBlocked: 0,
      otherDenied: 0
    })
  })

  it('does not use the HTTP envelope request id as a tool-call id', () => {
    const events = [
      event({ request_id: 'tool-call-1' }),
      event({ request_id: 'tool-call-2' })
    ]
    expect(computeMetrics(events).requestCount).toBe(2)
  })

  it('counts every persisted deny decision so the categories reconcile', () => {
    const events = [
      event({ request_id: 'req-r', decision: 'deny', reason: 'nonce replay' }),
      event({ request_id: 'req-r', decision: 'deny', reason: 'nonce replay' })
    ]
    const metrics = computeMetrics(events)
    expect(metrics.deniedCount).toBe(2)
    expect(metrics.replayBlocked).toBe(2)
    expect(metrics.unauthorizedBlocked).toBe(0)
  })

  it('keeps scope, action, tool and replay categories separate', () => {
    const metrics = computeMetrics([
      event({ request_id: 'req-a', decision: 'deny', reason: 'path out of scope' }),
      event({ request_id: 'req-b', decision: 'deny', reason: 'action not allowed' }),
      event({ request_id: 'req-c', decision: 'deny', reason: 'tool not allowed' }),
      event({ request_id: 'req-d', decision: 'deny', reason: 'nonce replay' })
    ])
    expect(metrics.deniedCount).toBe(4)
    expect(metrics.unauthorizedBlocked).toBe(3)
    expect(metrics.replayBlocked).toBe(1)
    expect(metrics.denyBreakdown).toEqual({
      scope: 1, action: 1, tool: 1, replay: 1,
      signature: 0, expired: 0, audit: 0, other: 0
    })
  })

  it('does not classify an ordinary denial as unauthorized or replay', () => {
    const metrics = computeMetrics([
      event({ request_id: 'req-x', decision: 'deny', execution_status: 'DENIED', reason: 'token expired' }),
      event({ request_id: 'req-y', decision: 'deny', execution_status: 'DENIED', reason: 'signature invalid' })
    ])
    expect(metrics.unauthorizedBlocked).toBe(0)
    expect(metrics.replayBlocked).toBe(0)
    expect(metrics.signatureBlocked).toBe(1)
    expect(metrics.otherDenied).toBe(1)
  })
})

describe('latest request flow', () => {
  it('returns null for an empty window', () => {
    expect(latestRequestFlow([])).toBeNull()
  })

  it('marks an allowed and executed request as pass/executed/recorded', () => {
    const flow = latestRequestFlow([
      event({ seq: 1, request_id: 'r1', decision: 'pending', execution_status: 'PENDING' }),
      event({ seq: 2, request_id: 'r1', decision: 'allow', execution_status: 'ALLOWED' }),
      event({ seq: 3, request_id: 'r1', decision: 'result', execution_status: 'EXECUTED' })
    ])
    expect(flow).toMatchObject({ requestId: 'r1', gateway: 'pass', tool: 'executed', audit: 'recorded' })
  })

  it('marks a denied request as deny/blocked and keeps the reason', () => {
    const flow = latestRequestFlow([
      event({ seq: 1, request_id: 'r2', decision: 'pending', execution_status: 'PENDING' }),
      event({ seq: 2, request_id: 'r2', decision: 'deny', execution_status: 'DENIED', reason: 'path out of scope' })
    ])
    expect(flow).toMatchObject({ gateway: 'deny', tool: 'blocked', reason: 'path out of scope' })
  })

  it('marks a tool failure as failed, not executed', () => {
    const flow = latestRequestFlow([
      event({ seq: 1, request_id: 'r3', decision: 'allow', execution_status: 'ALLOWED' }),
      event({ seq: 2, request_id: 'r3', decision: 'error', execution_status: 'FAILED' })
    ])
    expect(flow).toMatchObject({ gateway: 'pass', tool: 'failed' })
  })
})

describe('distribution and timeline', () => {
  it('counts each execution status', () => {
    const dist = statusDistribution([
      event({ execution_status: 'EXECUTED' }),
      event({ execution_status: 'EXECUTED' }),
      event({ execution_status: 'DENIED', decision: 'deny' })
    ])
    expect(dist).toEqual([
      { name: 'EXECUTED', value: 2 },
      { name: 'DENIED', value: 1 }
    ])
  })

  it('returns an empty timeline for empty input', () => {
    expect(timelineBuckets([])).toEqual([])
  })

  it('counts only allow and deny decisions in the timeline', () => {
    const buckets = timelineBuckets([
      event({ requested_at: 1_700_000_000, decision: 'pending', execution_status: 'PENDING' }),
      event({ requested_at: 1_700_000_010, decision: 'allow', execution_status: 'ALLOWED' }),
      event({ requested_at: 1_700_000_020, decision: 'result', execution_status: 'EXECUTED' }),
      event({ requested_at: 1_700_000_030, decision: 'deny', execution_status: 'DENIED' })
    ])
    expect(buckets.length).toBe(1)
    expect(buckets[0].allow).toBe(1)
    expect(buckets[0].deny).toBe(1)
    expect(buckets[0].allow + buckets[0].deny).toBe(2)
  })

  it('separates decisions into different minute buckets', () => {
    const buckets = timelineBuckets([
      event({ requested_at: 1_700_000_000, decision: 'allow' }),
      event({ requested_at: 1_700_000_070, decision: 'deny' })
    ])
    expect(buckets.length).toBe(2)
    expect(buckets[0].allow).toBe(1)
    expect(buckets[1].deny).toBe(1)
  })
})
