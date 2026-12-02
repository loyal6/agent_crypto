import { get, post } from './http'
import type {
  AuditCheckpointList,
  AuditEventsPage,
  AuditSealResult,
  AuditVerifyResult,
  MerkleProof
} from './types'

export interface AuditEventQuery {
  request_id?: string
  tool?: string
  decision?: string
  limit?: number
  offset?: number
}

/**
 * GET /api/audit/events
 * The backend caps `limit` at 200 and has no cursor pagination. `total` is the
 * number of records matching the server-side filters, not a global event count.
 */
export function fetchAuditEvents(query: AuditEventQuery = {}): Promise<AuditEventsPage> {
  return get<AuditEventsPage>('/api/audit/events', { ...query })
}

/** POST /api/audit/verify — read-only verification, never mutates the audit log. */
export function verifyAudit(checkpointId?: string): Promise<AuditVerifyResult> {
  return post<AuditVerifyResult>('/api/audit/verify', checkpointId ? { checkpoint_id: checkpointId } : {})
}

/** POST /api/audit/checkpoint — seal the current tail into a signed checkpoint. */
export function sealAuditCheckpoint(): Promise<AuditSealResult> {
  return post<AuditSealResult>('/api/audit/checkpoint', {}, 60000)
}

/** GET /api/audit/checkpoints */
export function fetchAuditCheckpoints(): Promise<AuditCheckpointList> {
  return get<AuditCheckpointList>('/api/audit/checkpoints')
}

/** Backwards-compatible name used by the existing dashboard store. */
export function fetchCheckpoints(): Promise<AuditCheckpointList> {
  return fetchAuditCheckpoints()
}

/**
 * GET /api/audit/checkpoints/{id}/merkle?leaf_index=N
 * `leaf_index` is checkpoint-relative. The backend maps it to `start + leaf_index`.
 */
export function fetchMerkleProof(checkpointId: string, leafIndex: number): Promise<MerkleProof> {
  return get<MerkleProof>(`/api/audit/checkpoints/${encodeURIComponent(checkpointId)}/merkle`, {
    leaf_index: leafIndex
  })
}
