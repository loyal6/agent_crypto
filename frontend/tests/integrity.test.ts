import { describe, expect, it } from 'vitest'
import type { AuditVerifyResult } from '@/api/types'
import { describeIntegrity } from '@/utils/integrity'

function result(overrides: Partial<AuditVerifyResult>): AuditVerifyResult {
  return {
    ok: true,
    status: 'VERIFIED',
    index: 10,
    reason: 'hash chain and checkpoints verified',
    covered_end: 10,
    total: 10,
    checkpoint_id: 'cp-1',
    ...overrides
  }
}

describe('integrity copy', () => {
  it('shows VERIFIED only when the backend says VERIFIED', () => {
    expect(describeIntegrity(result({})).label).toBe('已验证')
  })

  it('describes an uncovered tail as pending, with real counts', () => {
    const view = describeIntegrity(result({
      status: 'UNANCHORED',
      total: 436,
      covered_end: 435,
      reason: 'entries not covered by a signed checkpoint'
    }))
    expect(view.label).toBe('尾部待封存')
    expect(view.detail).toContain('435 / 436')
    expect(view.detail).toContain('1 条')
    expect(view.tail).toBe(true)
  })

  it('does not call every UNANCHORED result a tail gap', () => {
    const view = describeIntegrity(result({
      status: 'UNANCHORED',
      total: 20,
      covered_end: 10,
      reason: 'checkpoint signature missing'
    }))
    expect(view.label).toBe('覆盖不完整')
    expect(view.tail).toBe(false)
  })

  it('keeps tampering and invalid checkpoints separate from a tail gap', () => {
    expect(describeIntegrity(result({ status: 'TAMPERED' })).label).toBe('链已损坏')
    expect(describeIntegrity(result({ status: 'TAMPERED' })).tail).toBe(false)
    expect(describeIntegrity(result({ status: 'INVALID_CHECKPOINT' })).label).toBe('检查点异常')
    expect(describeIntegrity(result({ status: 'INVALID_CHECKPOINT' })).tail).toBe(false)
  })

  it('renders an unverified state before the first response', () => {
    expect(describeIntegrity(null)).toMatchObject({ label: '未验证', tail: false })
  })
})
