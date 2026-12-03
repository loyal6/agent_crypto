import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import type { AuditCheckpoint, AuditEvent, AuditVerifyResult, MerkleProof } from '@/api/types'
import { ApiError } from '@/api/http'
import {
  auditWindowStats,
  checkpointLeafIndex,
  classifyProofError,
  eventIntegrity,
  lifecycleForRequest,
  proofConsistency,
  proofResultView,
  sanitizeAuditPayload,
  shortHash,
  verificationView
} from '@/utils/audit-center'
import AuditLifecycle from '@/components/audit/AuditLifecycle.vue'
import CheckpointPanel from '@/components/audit/CheckpointPanel.vue'
import MerkleProofViewer from '@/components/audit/MerkleProofViewer.vue'

function event(patch: Partial<AuditEvent>): AuditEvent {
  return {
    seq: 1,
    log_id: 'log',
    request_id: 'req-1',
    jti: 'jti-1',
    agent_id: 'demo-agent',
    tool: 'read_file',
    action: 'read',
    scope: null,
    requested_at: 1_700_000_000,
    validation_result: 'PENDING',
    execution_status: 'PENDING',
    decision: 'pending',
    reason: 'request received',
    args_digest: 'a'.repeat(64),
    token_fingerprint: 'b'.repeat(64),
    prev_hash: 'c'.repeat(64),
    current_hash: 'd'.repeat(64),
    ...patch
  }
}

const checkpoint: AuditCheckpoint = {
  checkpoint_id: 'cp-1',
  start: 366,
  end: 374,
  count: 8,
  root: 'root-1',
  head: 'head-1',
  created_at: 1_700_000_100,
  sig_alg: 'Ed25519',
  key_id: 'key-1',
  sig: 'sig-1'
}

const proof: MerkleProof = {
  checkpoint_id: 'cp-1',
  algorithm: 'RFC6962-SHA256',
  root: 'root-1',
  start: 366,
  end: 374,
  leaf_count: 8,
  entry_seq: 371,
  leaf_index: 5,
  leaf_hash: 'leaf-1',
  entry_hash: 'entry-1',
  siblings: [
    { position: 'L', hash: 'left-1' },
    { position: 'R', hash: 'right-1' }
  ],
  proof_verified: true,
  signature_status: 'VERIFIED',
  sig_alg: 'Ed25519',
  key_id: 'key-1',
  created_at: 1_700_000_100,
  tree: { hash: 'root-1', leaf: true }
}

const unanchored: AuditVerifyResult = {
  ok: false,
  status: 'UNANCHORED',
  index: 382,
  reason: 'entries not covered by a signed checkpoint',
  covered_end: 382,
  total: 387,
  checkpoint_id: null
}

describe('audit window statistics', () => {
  it('counts events, unique request ids and only real allow/deny decisions', () => {
    const stats = auditWindowStats(
      [
        event({ seq: 1, request_id: 'a', decision: 'allow', requested_at: 10 }),
        event({ seq: 2, request_id: 'a', decision: 'pending', requested_at: 20 }),
        event({ seq: 3, request_id: 'b', decision: 'deny', requested_at: 30 }),
        event({ seq: 4, request_id: '', decision: 'result', requested_at: 40 })
      ],
      387,
      200,
      200
    )
    expect(stats.loaded).toBe(4)
    expect(stats.requestCount).toBe(2)
    expect(stats.allowCount).toBe(1)
    expect(stats.denyCount).toBe(1)
    expect(stats.earliest).toBe(10)
    expect(stats.latest).toBe(40)
    expect(stats.page).toBe(2)
    expect(stats.pageCount).toBe(2)
  })

  it('handles an empty page without inventing a page count', () => {
    const stats = auditWindowStats([], 0, 0, 200)
    expect(stats.page).toBe(1)
    expect(stats.pageCount).toBe(1)
    expect(stats.requestCount).toBe(0)
    expect(stats.earliest).toBeNull()
  })
})

describe('lifecycle association', () => {
  it('groups only the exact data.request_id and sorts by seq ascending', () => {
    const events = lifecycleForRequest(
      [
        event({ seq: 372, request_id: 'a', execution_status: 'EXECUTED' }),
        event({ seq: 370, request_id: 'a', execution_status: 'PENDING' }),
        event({ seq: 371, request_id: 'b', execution_status: 'ALLOWED' })
      ],
      'a'
    )
    expect(events.map((item) => item.seq)).toEqual([370, 372])
  })

  it('returns no lifecycle when request_id is missing', () => {
    expect(lifecycleForRequest([event({ request_id: '' })], '')).toEqual([])
  })
})

describe('checkpoint relative leaf index', () => {
  it('maps entry_seq inside the checkpoint to a relative leaf_index', () => {
    expect(checkpointLeafIndex(checkpoint, 366)).toBe(0)
    expect(checkpointLeafIndex(checkpoint, 371)).toBe(5)
    expect(checkpointLeafIndex(checkpoint, 373)).toBe(7)
  })

  it('does not treat the checkpoint end or outside seq as leaves', () => {
    expect(checkpointLeafIndex(checkpoint, 374)).toBeNull()
    expect(checkpointLeafIndex(checkpoint, 365)).toBeNull()
    expect(checkpointLeafIndex(null, 370)).toBeNull()
  })
})

describe('proof consistency and result states', () => {
  const selected = event({ seq: 371, request_id: 'a', execution_status: 'ALLOWED' })

  it('accepts a proof whose checkpoint, entry_seq, leaf_index and root match', () => {
    expect(proofConsistency(checkpoint, selected, proof).ok).toBe(true)
  })

  it('rejects a proof for a different entry_seq or root', () => {
    expect(proofConsistency(checkpoint, event({ seq: 370 }), proof).reason).toContain('entry_seq')
    expect(proofConsistency(checkpoint, selected, { ...proof, root: 'other-root' }).reason).toContain('Merkle Root')
  })

  it('separates proof verification from checkpoint signature status', () => {
    expect(proofResultView(proof).outcome).toBe('verified')
    expect(proofResultView({ ...proof, proof_verified: false }).outcome).toBe('invalid')
    const signature = proofResultView({ ...proof, signature_status: 'INVALID' })
    expect(signature.outcome).toBe('signature-invalid')
    expect(signature.title).toBe('CHECKPOINT SIGNATURE INVALID')
  })

  it('maps 404, 409 signature, 409 proof, 410 and 422 to distinct states', () => {
    expect(classifyProofError(new ApiError('NOT_FOUND', 'checkpoint not found', '', 404)).outcome).toBe('not-found')
    expect(
      classifyProofError(new ApiError('AUDIT_STORAGE_ERROR', 'checkpoint signature verification failed', '', 409)).outcome
    ).toBe('signature-invalid')
    expect(
      classifyProofError(new ApiError('AUDIT_STORAGE_ERROR', 'inclusion proof mismatch', '', 409)).title
    ).toBe('PROOF INVALID')
    expect(classifyProofError(new ApiError('GONE', 'archived result missing', '', 410)).outcome).toBe('history-unavailable')
    expect(classifyProofError(new ApiError('BAD_REQUEST', 'leaf index out of range', '', 422)).title).toContain('参数越界')
    expect(classifyProofError(new ApiError('UNAUTHORIZED', 'missing bearer token', '', 401)).title).toContain('认证/权限不足')
    expect(classifyProofError(new ApiError('FORBIDDEN', 'origin rejected', '', 403)).title).toContain('认证/权限不足')
    expect(classifyProofError(new Error('network down')).title).toBe('PROOF ERROR')
  })
})

describe('verification and per-event integrity', () => {
  it('renders UNANCHORED as incomplete coverage, never as HASH CHAIN VERIFIED', () => {
    const view = verificationView(unanchored)
    expect(view.tone).toBe('warn')
    expect(view.title).toBe('HASH CHAIN COVERAGE INCOMPLETE')
    expect(view.detail).toContain('seq 382')
    expect(view.chainChecked).toBe(true)
  })

  it('only marks VERIFIED when the backend says VERIFIED', () => {
    expect(verificationView({ ...unanchored, ok: true, status: 'VERIFIED' }).tone).toBe('ok')
    expect(verificationView({ ...unanchored, status: 'TAMPERED' }).title).toBe('HASH CHAIN INVALID')
  })

  it('derives row integrity from the real verification boundary', () => {
    expect(eventIntegrity(event({ seq: 381 }), unanchored)).toEqual({ label: '链已检查', tone: 'ok' })
    expect(eventIntegrity(event({ seq: 382 }), unanchored)).toEqual({ label: '未覆盖', tone: 'warn' })
    expect(eventIntegrity(event({ seq: 381 }), null)).toEqual({ label: '未验证', tone: 'neutral' })
    expect(eventIntegrity(event({ seq: 381, current_hash: '' }), unanchored)).toEqual({
      label: '字段缺失',
      tone: 'neutral'
    })
  })
})

describe('raw payload sanitisation', () => {
  it('removes complete tokens and private keys but keeps the fingerprint', () => {
    const sanitized = sanitizeAuditPayload({
      token: 'SECRET-TOKEN',
      authorization: 'Bearer SECRET',
      nested: { access_token: 'SECRET', private_key: 'SECRET', hmac_key: 'SECRET' },
      token_fingerprint: 'fp-123',
      args_digest: 'digest'
    })
    expect(JSON.stringify(sanitized)).not.toContain('SECRET')
    expect(sanitized).toMatchObject({ token_fingerprint: 'fp-123', args_digest: 'digest' })
  })
})

describe('long technical fields', () => {
  it('shortens long hashes for layout while preserving head and tail for identification', () => {
    const hash = '0123456789abcdef'.repeat(4)
    const short = shortHash(hash, 10, 6)
    expect(short).toBe(`${hash.slice(0, 10)}…${hash.slice(-6)}`)
    expect(shortHash('short', 10, 6)).toBe('short')
    expect(shortHash(null)).toBe('未提供')
  })
})

describe('checkpoint metadata panel', () => {
  const stubs = {
    ElAlert: { template: '<div class="alert"><slot /></div>' },
    ElButton: { template: '<button><slot /></button>' }
  }

  it('shows an explicit empty checkpoint state instead of fabricating a checkpoint', () => {
    const wrapper = mount(CheckpointPanel, {
      props: {
        checkpoints: [],
        loading: false,
        error: '',
        selectedId: '',
        signatureStatus: null
      },
      global: { stubs }
    })
    expect(wrapper.text()).toContain('尚无签名检查点')
    expect(wrapper.text()).toContain('后端尚未返回签名检查点')
  })

  it('does not present a signature as verified before the proof API returns a status', () => {
    const wrapper = mount(CheckpointPanel, {
      props: {
        checkpoints: [checkpoint],
        loading: false,
        error: '',
        selectedId: 'cp-1',
        signatureStatus: null
      },
      global: { stubs }
    })
    expect(wrapper.text()).toContain('未验证（点击验证）')
    expect(wrapper.text()).not.toContain('未提供')
    expect(wrapper.text()).toContain('签名是否有效以 Merkle Proof API 为准')
  })
})

describe('lifecycle component', () => {
  const stubs = { ElAlert: { template: '<div class="alert"><slot /></div>' } }

  it('renders the real PENDING, ALLOWED and EXECUTED sequence in order', () => {
    const wrapper = mount(AuditLifecycle, {
      props: {
        events: [
          event({ seq: 370, request_id: 'a', execution_status: 'PENDING', decision: 'pending' }),
          event({ seq: 371, request_id: 'a', execution_status: 'ALLOWED', decision: 'allow', validation_result: 'ALLOWED' }),
          event({ seq: 372, request_id: 'a', execution_status: 'EXECUTED', decision: 'result' })
        ],
        requestId: 'a',
        loading: false,
        error: '',
        selectedSeq: 371
      },
      global: { stubs }
    })
    expect(wrapper.findAll('.node-title').map((node) => node.text())).toEqual(['PENDING', 'ALLOWED', 'EXECUTED'])
    expect(wrapper.text()).toContain('seq 370 → 372')
  })

  it('shows a two-node denied lifecycle without inventing EXECUTED', () => {
    const wrapper = mount(AuditLifecycle, {
      props: {
        events: [
          event({ seq: 379, request_id: 'b', execution_status: 'PENDING', decision: 'pending' }),
          event({ seq: 380, request_id: 'b', execution_status: 'DENIED', decision: 'deny', validation_result: 'DENIED' })
        ],
        requestId: 'b',
        loading: false,
        error: '',
        selectedSeq: null
      },
      global: { stubs }
    })
    const titles = wrapper.findAll('.node-title').map((node) => node.text())
    expect(titles).toEqual(['PENDING', 'DENIED'])
    expect(titles).not.toContain('EXECUTED')
  })

  it('keeps OUTCOME_UNKNOWN as unknown instead of promoting it to success or failure', () => {
    const wrapper = mount(AuditLifecycle, {
      props: {
        events: [
          event({ seq: 380, request_id: 'c', execution_status: 'PENDING', decision: 'pending' }),
          event({ seq: 381, request_id: 'c', execution_status: 'ALLOWED', decision: 'allow', validation_result: 'ALLOWED' }),
          event({ seq: 382, request_id: 'c', execution_status: 'OUTCOME_UNKNOWN', decision: 'result' })
        ],
        requestId: 'c',
        loading: false,
        error: '',
        selectedSeq: null
      },
      global: { stubs }
    })
    const titles = wrapper.findAll('.node-title').map((node) => node.text())
    expect(titles).toEqual(['PENDING', 'ALLOWED', 'OUTCOME_UNKNOWN'])
    expect(titles).not.toContain('EXECUTED')
    expect(wrapper.text()).toContain('OUTCOME_UNKNOWN = 执行结果不确定')
  })

  it('does not render nodes when no request_id is selected', () => {
    const wrapper = mount(AuditLifecycle, {
      props: { events: [], requestId: null, loading: false, error: '', selectedSeq: null },
      global: { stubs }
    })
    expect(wrapper.findAll('.node')).toHaveLength(0)
    expect(wrapper.text()).toContain('尚未选择工具调用')
  })
})

describe('Merkle proof viewer', () => {
  it('shows proof and signature status as separate verified results', () => {
    const wrapper = mount(MerkleProofViewer, {
      props: {
        checkpoint,
        events: [event({ seq: 371, execution_status: 'ALLOWED' })],
        eventsLoading: false,
        eventsError: '',
        selectedSeq: 371,
        proof,
        loading: false,
        proofError: null
      },
      global: {
        stubs: {
          ElSelect: { template: '<div><slot /></div>' },
          ElOption: { template: '<div />' },
          ElButton: { template: '<button><slot /></button>' },
          ElAlert: { template: '<div><slot /></div>' },
          ElTag: { template: '<span><slot /></span>' }
        }
      }
    })
    expect(wrapper.text()).toContain('MERKLE PROOF VERIFIED')
    expect(wrapper.text()).toContain('PROOF · VERIFIED')
    expect(wrapper.text()).toContain('CHECKPOINT SIG · VERIFIED')
    expect(wrapper.text()).toContain('leaf_index = entry_seq − start = 371 − 366')
    expect(wrapper.text()).toContain('sibling 在左侧')
    expect(wrapper.text()).toContain('sibling 在右侧')
  })
})
