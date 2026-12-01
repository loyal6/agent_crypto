import { describe, expect, it } from 'vitest'
import type { AuditEvent } from '@/api/types'
import {
  classifyDeny,
  computeMetrics,
  groupByRequest,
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
    expect(classifyDeny('token expired')).toBe('expired')
    expect(classifyDeny('audit unavailable')).toBe('audit')
    expect(classifyDeny(null)).toBe('other')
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
    expect(computeMetrics(events)).toEqual({
      requestCount: 2,
      executedCount: 1,
      unauthorizedBlocked: 1,
      replayBlocked: 0
    })
  })

  it('does not use the HTTP envelope request id as a tool-call id', () => {
    const events = [
      event({ request_id: 'tool-call-1' }),
      event({ request_id: 'tool-call-2' })
    ]
    expect(computeMetrics(events).requestCount).toBe(2)
  })

  it('counts a replay request once even when it has multiple deny events', () => {
    const events = [
      event({ request_id: 'req-r', decision: 'deny', reason: 'nonce replay' }),
      event({ request_id: 'req-r', decision: 'deny', reason: 'nonce replay' })
    ]
    const metrics = computeMetrics(events)
    expect(metrics.replayBlocked).toBe(1)
    expect(metrics.unauthorizedBlocked).toBe(0)
  })

  it('keeps scope and replay categories separate', () => {
    const metrics = computeMetrics([
      event({ request_id: 'req-a', decision: 'deny', reason: 'path out of scope' }),
      event({ request_id: 'req-b', decision: 'deny', reason: 'nonce replay' })
    ])
    expect(metrics.unauthorizedBlocked).toBe(1)
    expect(metrics.replayBlocked).toBe(1)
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

  it('buckets allow and deny per minute', () => {
    const buckets = timelineBuckets([
      event({ requested_at: 1_700_000_000, decision: 'allow' }),
      event({ requested_at: 1_700_000_010, decision: 'deny' }),
      event({ requested_at: 1_700_000_070, decision: 'allow' })
    ])
    expect(buckets.length).toBe(2)
    expect(buckets[0].allow + buckets[0].deny).toBe(2)
  })
})
