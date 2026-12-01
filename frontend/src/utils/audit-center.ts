import { ApiError } from '@/api/http'
import type { AuditCheckpoint, AuditEvent, AuditVerifyResult, MerkleProof } from '@/api/types'

export type AuditTone = 'ok' | 'danger' | 'warn' | 'neutral' | 'brand'
export type ProofOutcome =
  | 'idle'
  | 'verified'
  | 'invalid'
  | 'signature-invalid'
  | 'not-found'
  | 'history-unavailable'
  | 'error'

export const EVENT_TYPE_NOT_PROVIDED = '未提供（后端事件模型无 event_type）'

export interface AuditExplorerQuery {
  requestId: string
  tool: string
  decision: string
  status: string
  seq: string
}

export const EMPTY_AUDIT_QUERY: AuditExplorerQuery = {
  requestId: '',
  tool: '',
  decision: '',
  status: '',
  seq: ''
}

export function auditTime(epochSeconds: number | null | undefined): string {
  if (epochSeconds === null || epochSeconds === undefined || !Number.isFinite(epochSeconds)) {
    return '未提供'
  }
  const date = new Date(epochSeconds * 1000)
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

export function clockTime(epochSeconds: number | null | undefined): string {
  if (epochSeconds === null || epochSeconds === undefined || !Number.isFinite(epochSeconds)) {
    return '--:--:--'
  }
  const date = new Date(epochSeconds * 1000)
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

export function shortHash(value: string | null | undefined, head = 10, tail = 6): string {
  if (!value) return '未提供'
  if (value.length <= head + tail + 1) return value
  return `${value.slice(0, head)}…${value.slice(-tail)}`
}

export function decisionLabel(decision: string | null | undefined): string {
  const labels: Record<string, string> = {
    allow: 'ALLOW',
    deny: 'DENY',
    pending: 'PENDING',
    result: 'RESULT'
  }
  return labels[decision || ''] || decision || '未提供'
}

export function decisionTone(decision: string | null | undefined): AuditTone {
  if (decision === 'allow') return 'ok'
  if (decision === 'deny') return 'danger'
  if (decision === 'pending') return 'warn'
  return 'neutral'
}

export interface AuditWindowStats {
  loaded: number
  total: number
  requestCount: number
  allowCount: number
  denyCount: number
  earliest: number | null
  latest: number | null
  offset: number
  limit: number
  page: number
  pageCount: number
}

/** Statistics are computed strictly from the current API page and its reported total. */
export function auditWindowStats(events: AuditEvent[], total: number, offset: number, limit: number): AuditWindowStats {
  const requestIds = new Set<string>()
  let allowCount = 0
  let denyCount = 0
  let earliest: number | null = null
  let latest: number | null = null
  for (const event of events) {
    if (event.request_id) requestIds.add(event.request_id)
    if (event.decision === 'allow') allowCount += 1
    else if (event.decision === 'deny') denyCount += 1
    if (earliest === null || event.requested_at < earliest) earliest = event.requested_at
    if (latest === null || event.requested_at > latest) latest = event.requested_at
  }
  const safeLimit = Math.max(1, limit)
  return {
    loaded: events.length,
    total,
    requestCount: requestIds.size,
    allowCount,
    denyCount,
    earliest,
    latest,
    offset,
    limit: safeLimit,
    page: Math.floor(offset / safeLimit) + 1,
    pageCount: Math.max(1, Math.ceil(total / safeLimit))
  }
}

export function windowRangeLabel(offset: number, loaded: number, total: number): string {
  if (loaded === 0) return `0 / ${total}`
  return `${offset + 1}–${offset + loaded} / ${total}`
}

export function lifecycleForRequest(events: AuditEvent[], requestId: string | null | undefined): AuditEvent[] {
  if (!requestId) return []
  return events.filter((event) => event.request_id === requestId).sort((a, b) => a.seq - b.seq)
}

/** leaf_index is relative to the checkpoint; it is never the global audit seq. */
export function checkpointLeafIndex(checkpoint: AuditCheckpoint | null, entrySeq: number): number | null {
  if (!checkpoint) return null
  if (entrySeq < checkpoint.start || entrySeq >= checkpoint.end) return null
  return entrySeq - checkpoint.start
}

export function checkpointRangeEvents(
  events: AuditEvent[],
  checkpoint: AuditCheckpoint | null
): AuditEvent[] {
  if (!checkpoint) return []
  return events
    .filter((event) => event.seq >= checkpoint.start && event.seq < checkpoint.end)
    .sort((a, b) => a.seq - b.seq)
}

export interface ProofConsistency {
  ok: boolean
  reason: string
}

/** Cross-check the API proof against the selected checkpoint and event, without recomputing crypto. */
export function proofConsistency(
  checkpoint: AuditCheckpoint | null,
  event: AuditEvent | null,
  proof: MerkleProof
): ProofConsistency {
  if (!checkpoint) return { ok: false, reason: '未选择检查点' }
  if (!event) return { ok: false, reason: '未选择审计事件' }
  if (proof.checkpoint_id !== checkpoint.checkpoint_id) {
    return { ok: false, reason: 'Proof 返回的 checkpoint_id 与当前选择不一致' }
  }
  if (proof.start !== checkpoint.start || proof.end !== checkpoint.end) {
    return { ok: false, reason: 'Proof 返回的检查点范围与当前检查点不一致' }
  }
  if (proof.root !== checkpoint.root) {
    return { ok: false, reason: 'Proof 返回的 Merkle Root 与当前检查点不一致' }
  }
  if (proof.entry_seq !== event.seq) {
    return { ok: false, reason: 'Proof 返回的 entry_seq 与所选审计事件不一致' }
  }
  const expected = checkpointLeafIndex(checkpoint, event.seq)
  if (expected === null || proof.leaf_index !== expected) {
    return { ok: false, reason: `leaf_index 映射不一致（期望 ${expected ?? '不在范围内'}）` }
  }
  return { ok: true, reason: '' }
}

export interface ProofResultView {
  outcome: ProofOutcome
  title: string
  detail: string
}

export function proofResultView(proof: MerkleProof | null): ProofResultView {
  if (!proof) {
    return { outcome: 'idle', title: '尚未验证 Merkle Proof', detail: '选择检查点与其中的审计记录后发起验证。' }
  }
  if (!proof.proof_verified) {
    return {
      outcome: 'invalid',
      title: 'PROOF INVALID',
      detail: '后端返回 proof_verified=false，该记录未通过包含证明。'
    }
  }
  if (proof.signature_status !== 'VERIFIED') {
    return {
      outcome: 'signature-invalid',
      title: 'CHECKPOINT SIGNATURE INVALID',
      detail: `包含证明通过，但检查点签名状态为 ${proof.signature_status || '未提供'}。`
    }
  }
  return {
    outcome: 'verified',
    title: 'MERKLE PROOF VERIFIED',
    detail: '该审计记录通过当前检查点的 Merkle Proof 验证，检查点签名验证通过。'
  }
}

export function proofOutcomeTone(outcome: ProofOutcome): AuditTone {
  if (outcome === 'verified') return 'ok'
  if (outcome === 'invalid' || outcome === 'signature-invalid') return 'danger'
  if (outcome === 'not-found' || outcome === 'history-unavailable') return 'warn'
  if (outcome === 'error') return 'danger'
  return 'neutral'
}

export interface ProofErrorView {
  outcome: ProofOutcome
  title: string
  code: string
  status: number
  detail: string
}

/** Map transport/API failures into the proof-specific states the UI must distinguish. */
export function classifyProofError(error: unknown): ProofErrorView {
  const apiError = error instanceof ApiError ? error : null
  const status = apiError?.status || 0
  const code = apiError?.code || 'NETWORK_ERROR'
  const message = apiError?.message || 'Merkle Proof 请求失败'
  const lower = message.toLowerCase()

  if (status === 404 || code === 'NOT_FOUND') {
    return { outcome: 'not-found', title: 'CHECKPOINT NOT FOUND', code, status, detail: message }
  }
  if (status === 410 || code === 'GONE') {
    return {
      outcome: 'history-unavailable',
      title: 'HISTORY UNAVAILABLE',
      code,
      status,
      detail: message
    }
  }
  if (status === 409 || code === 'AUDIT_STORAGE_ERROR') {
    const signatureOnly =
      lower.includes('signature') && !lower.includes('inclusion') && !lower.includes('root')
    return {
      outcome: signatureOnly ? 'signature-invalid' : 'invalid',
      title: signatureOnly ? 'CHECKPOINT SIGNATURE INVALID' : 'PROOF INVALID',
      code,
      status,
      detail: message
    }
  }
  if (status === 401 || status === 403) {
    return { outcome: 'error', title: 'PROOF ERROR · 认证/权限不足', code, status, detail: message }
  }
  if (status === 422) {
    return {
      outcome: 'error',
      title: 'PROOF ERROR · 参数越界',
      code,
      status,
      detail: message
    }
  }
  return { outcome: 'error', title: 'PROOF ERROR', code, status, detail: message }
}

export interface VerifyView {
  tone: AuditTone
  title: string
  detail: string
  chainChecked: boolean
}

/** The backend verify status spans hash chain, checkpoints and anchor coverage; keep the raw status. */
export function verificationView(result: AuditVerifyResult | null): VerifyView {
  if (!result) {
    return {
      tone: 'neutral',
      title: '尚未执行完整性验证',
      detail: '点击运行验证，由后端检查当前审计日志。',
      chainChecked: false
    }
  }
  switch (result.status) {
    case 'VERIFIED':
      return {
        tone: 'ok',
        title: 'AUDIT LOG VERIFIED',
        detail: '后端验证范围内未发现不一致，检查点与锚点覆盖完整。',
        chainChecked: true
      }
    case 'UNANCHORED':
      return {
        tone: 'warn',
        title: 'HASH CHAIN COVERAGE INCOMPLETE',
        detail: `链已检查到 seq ${Math.max(
          result.covered_end - 1,
          0
        )}，从 seq ${result.covered_end} 起的尾部记录尚未被签名检查点覆盖；不能称为全局完整通过。`,
        chainChecked: true
      }
    case 'TAMPERED':
      return {
        tone: 'danger',
        title: 'HASH CHAIN INVALID',
        detail: '后端发现审计记录之间的哈希链接不一致。',
        chainChecked: true
      }
    case 'MISSING':
      return {
        tone: 'danger',
        title: 'AUDIT LOG MISSING',
        detail: '后端无法读取或恢复审计日志。',
        chainChecked: false
      }
    case 'INVALID_CHECKPOINT':
      return {
        tone: 'danger',
        title: 'CHECKPOINT INVALID',
        detail: '检查点签名或 Merkle Root 校验失败。',
        chainChecked: true
      }
    default:
      return {
        tone: 'warn',
        title: result.ok ? result.status : `VERIFY · ${result.status}`,
        detail: result.reason || '后端返回了未识别的验证状态。',
        chainChecked: false
      }
  }
}

export interface EventIntegrityView {
  label: string
  tone: AuditTone
}

/**
 * Per-row integrity is explicitly derived from the latest whole-log verification.
 * A single record's prev_hash/current_hash is never presented as chain-wide proof.
 */
export function eventIntegrity(
  event: AuditEvent,
  result: AuditVerifyResult | null
): EventIntegrityView {
  if (!event.prev_hash || !event.current_hash) return { label: '字段缺失', tone: 'neutral' }
  if (!result) return { label: '未验证', tone: 'neutral' }
  if (result.status === 'VERIFIED') return { label: '已覆盖', tone: 'ok' }
  if (result.status === 'UNANCHORED') {
    return event.seq >= result.covered_end
      ? { label: '未锚定', tone: 'warn' }
      : { label: '链已检查', tone: 'ok' }
  }
  if (result.status === 'TAMPERED') return { label: '链异常', tone: 'danger' }
  if (result.status === 'INVALID_CHECKPOINT') return { label: '检查点异常', tone: 'danger' }
  if (result.status === 'MISSING') return { label: '日志缺失', tone: 'danger' }
  return { label: result.status, tone: 'warn' }
}

export function describeApiError(error: unknown): string {
  if (error instanceof ApiError) {
    const status = error.status ? `HTTP ${error.status} · ` : ''
    return `${status}${error.code} · ${error.message}`
  }
  return error instanceof Error ? error.message : '请求失败'
}

export function formatJson(value: unknown): string {
  try {
    return JSON.stringify(value, null, 2)
  } catch {
    return String(value)
  }
}

const SENSITIVE_KEYS = new Set([
  'token',
  'access_token',
  'raw_token',
  'authorization',
  'bearer',
  'secret',
  'private_key',
  'hmac_key',
  'api_token',
  'credential'
])

/** Raw payload display must never expose a complete token, private key or HMAC key. */
export function sanitizeAuditPayload(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sanitizeAuditPayload)
  if (!value || typeof value !== 'object') return value
  const output: Record<string, unknown> = {}
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    if (SENSITIVE_KEYS.has(key.toLowerCase())) continue
    output[key] = sanitizeAuditPayload(child)
  }
  return output
}
