import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { fetchHealth, fetchSystemInfo } from '@/api/system'
import { fetchAuditEvents, fetchCheckpoints, verifyAudit } from '@/api/audit'
import { fetchExperiments } from '@/api/experiments'
import { ApiError } from '@/api/http'
import { computeMetrics, statusDistribution, timelineBuckets } from '@/utils/aggregate'
import type {
  AuditCheckpoint,
  AuditEvent,
  AuditEventsPage,
  AuditVerifyResult,
  ExperimentSummary,
  HealthInfo,
  SystemInfo
} from '@/api/types'

export const useDashboardStore = defineStore('dashboard', () => {
  const health = ref<HealthInfo | null>(null)
  const system = ref<SystemInfo | null>(null)
  const eventPage = ref<AuditEventsPage | null>(null)
  const events = ref<AuditEvent[]>([])
  const checkpoints = ref<AuditCheckpoint[]>([])
  const verification = ref<AuditVerifyResult | null>(null)
  const experiments = ref<ExperimentSummary[]>([])

  const loading = ref(false)
  const refreshing = ref(false)
  const failures = ref<string[]>([])
  const lastUpdated = ref<Date | null>(null)
  const latencyMs = ref<number | null>(null)

  let inFlight: Promise<void> | null = null

  const metrics = computed(() => computeMetrics(events.value))
  const distribution = computed(() => statusDistribution(events.value))
  const timeline = computed(() => timelineBuckets(events.value))
  const recentExperiments = computed(() => experiments.value.slice(0, 6))

  async function load(): Promise<void> {
    if (inFlight) return inFlight
    const firstLoad = !lastUpdated.value
    loading.value = firstLoad
    refreshing.value = !firstLoad
    failures.value = []
    const started = performance.now()

    inFlight = (async () => {
      const results = await Promise.allSettled([
        fetchHealth(),
        fetchSystemInfo(),
        fetchAuditEvents({ limit: 200, offset: 0 }),
        fetchCheckpoints(),
        verifyAudit(),
        fetchExperiments()
      ])
      const [h, s, ev, cps, ver, ex] = results
      if (h.status === 'fulfilled') health.value = h.value
      else failures.value.push(describe('health', h.reason))
      if (s.status === 'fulfilled') system.value = s.value
      else failures.value.push(describe('system/info', s.reason))
      if (ev.status === 'fulfilled') {
        eventPage.value = ev.value
        events.value = ev.value.events
      } else failures.value.push(describe('audit/events', ev.reason))
      if (cps.status === 'fulfilled') checkpoints.value = cps.value.checkpoints
      else failures.value.push(describe('audit/checkpoints', cps.reason))
      if (ver.status === 'fulfilled') verification.value = ver.value
      else failures.value.push(describe('audit/verify', ver.reason))
      if (ex.status === 'fulfilled') experiments.value = ex.value.experiments
      else failures.value.push(describe('experiments', ex.reason))

      latencyMs.value = Math.round(performance.now() - started)
      lastUpdated.value = new Date()
      loading.value = false
      refreshing.value = false
      inFlight = null
    })()

    return inFlight
  }

  function describe(label: string, failure: unknown): string {
    if (failure instanceof ApiError) return `${label}: ${failure.code} ${failure.message}`
    return `${label}: 请求失败`
  }

  return {
    health, system, eventPage, events, checkpoints, verification, experiments,
    loading, refreshing, failures, lastUpdated, latencyMs,
    metrics, distribution, timeline, recentExperiments, load
  }
})
