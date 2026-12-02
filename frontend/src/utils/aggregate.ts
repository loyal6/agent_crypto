import type { AuditEvent } from '@/api/types'

export type DenyClass =
  | 'replay'
  | 'scope'
  | 'action'
  | 'signature'
  | 'expired'
  | 'audit'
  | 'other'

/** Map the Gateway rejection text onto the categories shown on the dashboard. */
export function classifyDeny(reason: string | null | undefined): DenyClass {
  const text = (reason || '').toLowerCase()
  if (!text) return 'other'
  if (text.includes('replay') || text.includes('max_uses')) return 'replay'
  if (text.includes('audit')) return 'audit'
  if (text.includes('signature') || text.includes('malformed')) return 'signature'
  if (text.includes('expired')) return 'expired'
  if (text.includes('out of scope') || text.includes('scope')) return 'scope'
  if (text.includes('not allowed') || text.includes('action')) return 'action'
  return 'other'
}

export interface DashboardMetrics {
  requestCount: number
  executedCount: number
  unauthorizedBlocked: number
  replayBlocked: number
  otherDenied: number
}

export type EventStage =
  | 'PENDING'
  | 'ALLOWED'
  | 'DENIED'
  | 'EXECUTED'
  | 'FAILED'
  | 'OUTCOME_UNKNOWN'

const STAGE_LABELS: Record<EventStage, string> = {
  PENDING: '授权处理中',
  ALLOWED: '授权通过',
  DENIED: '授权拒绝',
  EXECUTED: '执行完成',
  FAILED: '执行失败',
  OUTCOME_UNKNOWN: '结果未知'
}

/** The persisted execution status is the lifecycle stage; keep its raw code for display. */
export function eventStage(event: AuditEvent): EventStage | string {
  const status = event.execution_status
  if (status in STAGE_LABELS) return status as EventStage
  return status || 'UNKNOWN'
}

export function eventStageLabel(event: AuditEvent): string {
  const stage = eventStage(event)
  return STAGE_LABELS[stage as EventStage] || String(stage)
}

export function stageLabel(code: string | null | undefined): string {
  if (!code) return '未知'
  return STAGE_LABELS[code as EventStage] || code
}

export interface AuthorizationStats {
  allowed: number
  denied: number
  pending: number
  results: number
}

/** Authorization decision view: only true allow/deny events, never lifecycle events. */
export function authorizationStats(events: AuditEvent[]): AuthorizationStats {
  const stats: AuthorizationStats = { allowed: 0, denied: 0, pending: 0, results: 0 }
  for (const event of events) {
    if (event.decision === 'allow') stats.allowed += 1
    else if (event.decision === 'deny') stats.denied += 1
    else if (event.decision === 'pending') stats.pending += 1
    else if (event.decision === 'result') stats.results += 1
  }
  return stats
}

/** One tool call emits several lifecycle events; count each request_id once. */
export function groupByRequest(events: AuditEvent[]): Map<string, AuditEvent[]> {
  const groups = new Map<string, AuditEvent[]>()
  for (const event of events) {
    const key = event.request_id || `seq-${event.seq}`
    const bucket = groups.get(key)
    if (bucket) bucket.push(event)
    else groups.set(key, [event])
  }
  return groups
}

export function computeMetrics(events: AuditEvent[]): DashboardMetrics {
  const groups = groupByRequest(events)
  let executedCount = 0
  let unauthorizedBlocked = 0
  let replayBlocked = 0
  let otherDenied = 0
  for (const group of groups.values()) {
    if (group.some((event) => event.execution_status === 'EXECUTED')) executedCount += 1
    const denyClasses = group
      .filter((event) => event.decision === 'deny')
      .map((event) => classifyDeny(event.reason))
    if (denyClasses.includes('replay')) replayBlocked += 1
    if (denyClasses.includes('scope') || denyClasses.includes('action')) unauthorizedBlocked += 1
    if (denyClasses.some((value) => !['replay', 'scope', 'action'].includes(value))) otherDenied += 1
  }
  return {
    requestCount: groups.size,
    executedCount,
    unauthorizedBlocked,
    replayBlocked,
    otherDenied
  }
}

export function statusDistribution(events: AuditEvent[]): Array<{ name: string; value: number }> {
  const counts = new Map<string, number>()
  for (const event of events) {
    const status = event.execution_status || 'UNKNOWN'
    counts.set(status, (counts.get(status) || 0) + 1)
  }
  return [...counts.entries()].map(([name, value]) => ({ name, value }))
}

export interface TimelineBucket {
  label: string
  allow: number
  deny: number
}

/** Count only real allow/deny decisions; PENDING/EXECUTED/result events are excluded. */
export function timelineBuckets(events: AuditEvent[], maxDecisions = 120): TimelineBucket[] {
  const decisions = events
    .filter((event) => event.decision === 'allow' || event.decision === 'deny')
    .sort((a, b) => a.requested_at - b.requested_at)
    .slice(-maxDecisions)
  const buckets = new Map<string, TimelineBucket>()
  for (const event of decisions) {
    const date = new Date(event.requested_at * 1000)
    const label = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
    const bucket = buckets.get(label) || { label, allow: 0, deny: 0 }
    if (event.decision === 'deny') bucket.deny += 1
    else bucket.allow += 1
    buckets.set(label, bucket)
  }
  return [...buckets.values()]
}
