import { get, post } from './http'
import type {
  AuditCheckpoint,
  AuditEventsPage,
  AuditVerifyResult
} from './types'

export interface AuditEventQuery {
  request_id?: string
  tool?: string
  decision?: 'allow' | 'deny'
  limit?: number
  offset?: number
}

export function fetchAuditEvents(query: AuditEventQuery = {}): Promise<AuditEventsPage> {
  return get<AuditEventsPage>('/api/audit/events', { ...query })
}

export function verifyAudit(checkpointId?: string | null): Promise<AuditVerifyResult> {
  return post<AuditVerifyResult>('/api/audit/verify', checkpointId ? { checkpoint_id: checkpointId } : {})
}

export function fetchCheckpoints(): Promise<{ count: number; checkpoints: AuditCheckpoint[] }> {
  return get<{ count: number; checkpoints: AuditCheckpoint[] }>('/api/audit/checkpoints')
}
