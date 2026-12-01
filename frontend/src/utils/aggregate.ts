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
  for (const group of groups.values()) {
    if (group.some((event) => event.execution_status === 'EXECUTED')) executedCount += 1
    const denyClasses = group
      .filter((event) => event.decision === 'deny')
      .map((event) => classifyDeny(event.reason))
    if (denyClasses.includes('replay')) replayBlocked += 1
    if (denyClasses.includes('scope') || denyClasses.includes('action')) unauthorizedBlocked += 1
  }
  return {
    requestCount: groups.size,
    executedCount,
    unauthorizedBlocked,
    replayBlocked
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

/** Bucket the most recent events by minute for a compact allow/deny timeline. */
export function timelineBuckets(events: AuditEvent[], maxEvents = 120): TimelineBucket[] {
  const recent = [...events].sort((a, b) => a.requested_at - b.requested_at).slice(-maxEvents)
  const buckets = new Map<string, TimelineBucket>()
  for (const event of recent) {
    const date = new Date(event.requested_at * 1000)
    const label = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
    const bucket = buckets.get(label) || { label, allow: 0, deny: 0 }
    if (event.decision === 'deny') bucket.deny += 1
    else bucket.allow += 1
    buckets.set(label, bucket)
  }
  return [...buckets.values()]
}
