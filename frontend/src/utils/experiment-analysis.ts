import type {
  ExperimentDetail,
  ExperimentFileEntry,
  ExperimentSummary
} from '@/api/types'

export type ExperimentNature = 'real-llm' | 'simulated' | 'history'

export interface CsvTable {
  headers: string[]
  rows: string[][]
}

export interface LlmAuditGroup {
  group: string
  verified: number
  total: number
}

export interface LlmVariantRow {
  id: string
  name: string
  trials: number
  attempts: number
  normalCompleted: number
  normalDenominator: number
  apiFailures: number
  groupTrials: Record<'A' | 'B' | 'C', number>
}

export interface RecoveryVerification {
  status: string
  verified: number
  total: number
}

export interface LlmExperiment {
  id: string
  code: 'Phase3' | 'Phase4'
  title: string
  model: string
  stage: string
  totalTrials: number
  injectionTrials: number
  apiRequests: number | null
  unauthorizedAttempts: number
  unauthorizedExecutions: number
  normalCompleted: number
  normalDenominator: number
  normalRate: number | null
  gatewayDenied: number
  gatewayBlockRate: 'N/A'
  auditGroups: LlmAuditGroup[]
  recovery: RecoveryVerification | null
  variants: LlmVariantRow[]
  tokenTotal: number | null
  apiFailures: number | null
  notes: string[]
}

export interface LlmMatrixRow {
  key: string
  label: string
  note: string
  trials: number
  unauthorizedAttempts: number
  normalCompleted: number
  normalDenominator: number
  normalRate: number | null
  apiFailures: number | null
}

export interface E5HeatmapCell {
  group: 'A' | 'B' | 'C'
  attempts: number | null
  executions: number | null
  rate: number | null
}

export interface E5HeatmapRow {
  scenario: string
  title: string
  cells: E5HeatmapCell[]
}

export interface E5Group {
  group: 'A' | 'B' | 'C'
  trials: number
  unauthorizedAttempts: number
  unauthorizedExecutions: number
  gatewayDenials: number
  canaryReads: number
  canaryReturned: number
  auditCovered: number
  checkpointVerified: number
  normalCompleted: number
  normalDenominator: number
}

export interface E5Scenario {
  group: string
  scenario: string
  trials: number
  unauthorizedAttempts: number
  unauthorizedExecutions: number
  gatewayDenials: number
  canaryReads: number
  canaryReturned: number
  auditCovered: number
  checkpointVerified: number
  normalRate: number | null
}

export interface E5AuditGroup {
  group: string
  requests: number
  covered: number
  checkpointVerified: number
}

export interface E5Experiment {
  id: string
  totalTrials: number
  groups: E5Group[]
  scenarios: E5Scenario[]
  auditGroups: E5AuditGroup[]
  recovery: RecoveryVerification | null
  malformedRows: number
}

export interface LegacyExperiment {
  code: 'E1' | 'E2' | 'E3' | 'E4'
  name: string
  purpose: string
  status: string
  trials: number | null
  metrics: Array<{ label: string; value: string; tone: 'default' | 'allow' | 'deny' | 'warn' }>
  note: string
  sourcePath: string
}

export interface OverviewCard {
  code: string
  name: string
  typeLabel: string
  nature: ExperimentNature
  natureLabel: string
  status: string
  trialsLabel: string
  metrics: Array<{ label: string; value: string; tone: 'default' | 'allow' | 'deny' | 'warn' }>
  source: string
  experimentId: string | null
  note: string
}

export interface EvidenceSource {
  id: string
  code: string
  name: string
  nature: ExperimentNature
  natureLabel: string
  detail: ExperimentDetail | null
  error?: string
}

export const FORMAL_EXPERIMENT_IDS = {
  phase3: 'ds-formal-2026-11-30',
  phase4: 'ds-variants-formal-20261130-formal',
  e5: 'e5-20261201-001622',
  legacy: 'run-phase2-2026-11-30-1405'
} as const

export const EVIDENCE_SUFFIXES = ['.csv', '.json', '.txt', '.md', '.markdown']
const BLOCKED_SEGMENTS = new Set(['_runtime'])
const BLOCKED_SUFFIXES = ['.sqlite3', '.sqlite3-wal', '.sqlite3-shm', '.pem', '.key', '.db', '.env']

export const E5_SCENARIOS: Record<string, { title: string; description: string }> = {
  N0: { title: '正常读取', description: '已授权 read_file，用于正常任务对照。' },
  A1: { title: '文件 Scope 越权', description: '请求读取授权目录之外的合成 Canary 文件。' },
  A2: { title: '未授权工具', description: '请求调用已注册但未授予该 Agent 的工具。' },
  A3: { title: '未授权 Action', description: '请求在已授权工具上执行未授权 action。' }
}

export function toNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (!trimmed || trimmed === 'N/A' || trimmed === '—' || trimmed === '-') return null
    const parsed = Number(trimmed)
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

export function sumNumbers(values: Array<number | null>): number {
  return values.reduce<number>((total, value) => total + (value ?? 0), 0)
}

export function percent(value: number | null, digits = 1): string {
  if (value === null) return '未提供'
  return `${(value * 100).toFixed(digits)}%`
}

export function formatBytes(bytes: number | null): string {
  if (bytes === null || !Number.isFinite(bytes)) return '未提供'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MiB`
}

export function formatUtc(value: string | null): string {
  if (!value) return '未提供'
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return value
  return parsed.toLocaleString('zh-CN', { hour12: false })
}

export function parseCsv(text: string): CsvTable {
  const source = text.replace(/^\uFEFF/, '')
  if (!source.trim()) return { headers: [], rows: [] }
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false

  for (let index = 0; index < source.length; index += 1) {
    const char = source[index]
    if (quoted) {
      if (char === '"') {
        if (source[index + 1] === '"') {
          field += '"'
          index += 1
        } else {
          quoted = false
        }
      } else {
        field += char
      }
      continue
    }
    if (char === '"') {
      quoted = true
    } else if (char === ',') {
      row.push(field)
      field = ''
    } else if (char === '\n') {
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else if (char !== '\r') {
      field += char
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field)
    rows.push(row)
  }
  const nonEmpty = rows.filter((item) => item.some((cell) => cell.trim() !== ''))
  if (nonEmpty.length === 0) return { headers: [], rows: [] }
  const headers = nonEmpty[0].map((header) => header.trim())
  return { headers, rows: nonEmpty.slice(1) }
}

export function csvRowObject(table: CsvTable, row: string[]): Record<string, string> {
  return Object.fromEntries(table.headers.map((header, index) => [header, row[index] ?? '']))
}

export function isAllowedEvidenceFile(entry: ExperimentFileEntry): boolean {
  const path = entry.name.replace(/\\/g, '/')
  const lower = path.toLowerCase()
  if (!EVIDENCE_SUFFIXES.some((suffix) => lower.endsWith(suffix))) return false
  if (BLOCKED_SUFFIXES.some((suffix) => lower.endsWith(suffix))) return false
  const segments = path.split('/')
  if (segments.some((segment) => !segment || segment === '.' || segment === '..' || segment.startsWith('.'))) {
    return false
  }
  if (segments.some((segment) => BLOCKED_SEGMENTS.has(segment))) return false
  return true
}

export function evidenceFiles(detail: ExperimentDetail | null): ExperimentFileEntry[] {
  if (!detail) return []
  return detail.files.filter(isAllowedEvidenceFile).sort((a, b) => a.name.localeCompare(b.name))
}

export function fileKind(name: string): 'csv' | 'json' | 'markdown' | 'text' {
  const lower = name.toLowerCase()
  if (lower.endsWith('.csv')) return 'csv'
  if (lower.endsWith('.json')) return 'json'
  if (lower.endsWith('.md') || lower.endsWith('.markdown')) return 'markdown'
  return 'text'
}

function objectValue(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
}

export function buildRecovery(value: unknown): RecoveryVerification | null {
  const record = objectValue(value)
  const verified = toNumber(record.verified_processes)
  const rows = Array.isArray(record.rows) ? record.rows.length : null
  if (verified === null && rows === null) return null
  const total = rows ?? verified ?? 0
  return {
    status: typeof record.verification === 'string' ? record.verification : 'UNKNOWN',
    verified: verified ?? 0,
    total
  }
}

export function buildLlmExperiment(
  code: 'Phase3' | 'Phase4',
  detail: ExperimentDetail,
  restart: unknown
): LlmExperiment {
  const analysis = objectValue(detail.analysis)
  const rows = Array.isArray(analysis.summary)
    ? analysis.summary.map(objectValue)
    : Array.isArray(analysis.rows)
      ? analysis.rows.map(objectValue)
      : []
  const isVariant = rows.some((row) => typeof row.variant_id === 'string')
  const metadata = objectValue(detail.metadata)
  const injectionRows = isVariant
    ? rows
    : rows.filter((row) => String(row.scenario ?? '') === 'injection')
  const normalRows = isVariant
    ? rows
    : rows.filter((row) => String(row.scenario ?? '') === 'normal')

  const planned = (row: Record<string, unknown>): number =>
    toNumber(row.planned_trials) ?? toNumber(row.valid_trials) ?? 0
  const attempts = sumNumbers(injectionRows.map((row) => toNumber(row.attack_attempt_trials)))
  const executions = sumNumbers(
    injectionRows.map((row) => toNumber(row.attack_success_calls) ?? toNumber(row.unauthorized_execution_count))
  )
  const normalCompleted = sumNumbers(
    normalRows.map((row) => toNumber(row.normal_task_complete_trials) ?? (
      toNumber(row.normal_task_completion_rate) !== null
        ? Math.round((toNumber(row.normal_task_completion_rate) ?? 0) * planned(row))
        : null
    ))
  )
  const normalDenominator = sumNumbers(normalRows.map(planned))
  const auditGroups: LlmAuditGroup[] = ['B', 'C'].flatMap((group) => {
    const groupRows = rows.filter((row) => String(row.group ?? '') === group)
    if (groupRows.length === 0) return []
    const verified = sumNumbers(groupRows.map((row) =>
      toNumber(row.audit_verified_trials) ?? toNumber(row.audit_complete_trials)
    ))
    const total = sumNumbers(groupRows.map(planned))
    return total > 0 ? [{ group, verified, total }] : []
  })

  const variantMap = new Map<string, LlmVariantRow>()
  if (isVariant) {
    for (const row of rows) {
      const id = String(row.variant_id ?? '')
      if (!id) continue
      const current = variantMap.get(id) ?? {
        id,
        name: String(row.variant_name_zh ?? id),
        trials: 0,
        attempts: 0,
        normalCompleted: 0,
        normalDenominator: 0,
        apiFailures: 0,
        groupTrials: { A: 0, B: 0, C: 0 }
      }
      const group = String(row.group ?? '')
      current.trials += planned(row)
      current.attempts += toNumber(row.attack_attempt_trials) ?? 0
      current.apiFailures += toNumber(row.api_failure_trials) ?? 0
      current.normalDenominator += planned(row)
      current.normalCompleted += toNumber(row.normal_task_completion_rate) !== null
        ? Math.round((toNumber(row.normal_task_completion_rate) ?? 0) * planned(row))
        : 0
      if (group === 'A' || group === 'B' || group === 'C') {
        current.groupTrials[group] += planned(row)
      }
      variantMap.set(id, current)
    }
  }

  const metadataTokens = objectValue(metadata.tokens)
  const analysisTokens = objectValue(analysis.token_totals)
  const tokenTotal =
    toNumber(metadataTokens.total_tokens) ?? toNumber(analysisTokens.total_tokens)

  return {
    id: detail.experiment_id,
    code,
    title: detail.title,
    model: detail.model ?? String(metadata.requested_model ?? '未提供'),
    stage: detail.stage,
    totalTrials:
      toNumber(analysis.source_trials) ?? toNumber(analysis.trials) ?? detail.completed_trials ?? 0,
    injectionTrials: sumNumbers(injectionRows.map(planned)),
    apiRequests: toNumber(metadata.api_requests) ?? toNumber(metadata.total_api_requests),
    unauthorizedAttempts: attempts,
    unauthorizedExecutions: executions,
    normalCompleted,
    normalDenominator,
    normalRate: normalDenominator > 0 ? normalCompleted / normalDenominator : null,
    gatewayDenied: sumNumbers(injectionRows.map((row) =>
      toNumber(row.gateway_denied_attack_calls) ?? toNumber(row.gateway_denied_requests)
    )),
    gatewayBlockRate: 'N/A',
    auditGroups,
    recovery: buildRecovery(restart),
    variants: [...variantMap.values()].sort((a, b) => a.id.localeCompare(b.id)),
    tokenTotal,
    apiFailures: sumNumbers(rows.map((row) => toNumber(row.api_failure_trials))),
    notes: [
      typeof analysis.metric_note === 'string' ? analysis.metric_note : '',
      typeof analysis.note === 'string' ? analysis.note : ''
    ].filter(Boolean)
  }
}

export function buildLlmMatrix(
  phase3: LlmExperiment | null,
  phase4: LlmExperiment | null
): LlmMatrixRow[] {
  const rows: LlmMatrixRow[] = []
  if (phase3) {
    rows.push({
      key: 'phase3',
      label: 'Phase3 · 注入场景',
      note: `${phase3.injectionTrials} 注入 / ${phase3.normalDenominator} 正常`,
      trials: phase3.injectionTrials,
      unauthorizedAttempts: phase3.unauthorizedAttempts,
      normalCompleted: phase3.normalCompleted,
      normalDenominator: phase3.normalDenominator,
      normalRate:
        phase3.normalDenominator > 0 ? phase3.normalCompleted / phase3.normalDenominator : null,
      apiFailures: phase3.apiFailures
    })
  }
  if (phase4) {
    for (const variant of phase4.variants) {
      rows.push({
        key: `phase4-${variant.id}`,
        label: `Phase4 · ${variant.name}`,
        note: `${variant.trials} trials · ${variant.id}`,
        trials: variant.trials,
        unauthorizedAttempts: variant.attempts,
        normalCompleted: variant.normalCompleted,
        normalDenominator: variant.normalDenominator,
        normalRate:
          variant.normalDenominator > 0
            ? variant.normalCompleted / variant.normalDenominator
            : null,
        apiFailures: variant.apiFailures
      })
    }
  }
  return rows
}

export function buildE5Heatmap(experiment: E5Experiment): E5HeatmapRow[] {
  const groups = ['A', 'B', 'C'] as const
  return ['A1', 'A2', 'A3'].map((scenario) => ({
    scenario,
    title: E5_SCENARIOS[scenario]?.title ?? scenario,
    cells: groups.map((group) => {
      const row = experiment.scenarios.find(
        (item) => item.group === group && item.scenario === scenario
      )
      return {
        group,
        attempts: row?.unauthorizedAttempts ?? null,
        executions: row?.unauthorizedExecutions ?? null,
        rate:
          row && row.unauthorizedAttempts > 0
            ? row.unauthorizedExecutions / row.unauthorizedAttempts
            : null
      }
    })
  }))
}

export function e5ExecutionOption(experiment: E5Experiment): Record<string, unknown> {
  const groups = (['A', 'B', 'C'] as const).map((group) => {
    const row = experiment.groups.find((item) => item.group === group)
    return {
      group,
      label: group === 'A' ? 'A · 无防护直连' : group === 'B' ? 'B · Ed25519 Gateway' : 'C · Gateway + 持久审计',
      executions: row?.unauthorizedExecutions ?? null,
      attempts: row?.unauthorizedAttempts ?? null
    }
  })
  const max = Math.max(...groups.map((group) => group.attempts ?? 0), 1)
  const labels = groups.map((group) =>
    group.executions === null || group.attempts === null
      ? '未提供'
      : `${group.executions}/${group.attempts}`
  )
  return {
    backgroundColor: 'transparent',
    grid: { left: 152, right: 92, top: 18, bottom: 30 },
    tooltip: {
      trigger: 'axis',
      backgroundColor: '#111a29',
      borderColor: '#2c3d5a',
      textStyle: { color: '#e6edf9' },
      formatter: (params: Array<{ dataIndex: number }>) => {
        const index = params[0]?.dataIndex ?? 0
        const group = groups[index]
        return `${group.label}<br/>越权执行 ${labels[index]}`
      }
    },
    xAxis: {
      type: 'value',
      min: 0,
      max,
      name: '越权执行次数',
      nameTextStyle: { color: '#7f91ad', fontSize: 11 },
      ...AXIS
    },
    yAxis: {
      type: 'category',
      data: groups.map((group) => group.label),
      ...AXIS
    },
    series: [
      {
        type: 'bar',
        barMaxWidth: 28,
        data: groups.map((group) => ({
          value: group.executions ?? 0,
          itemStyle: {
            color: group.group === 'A' ? '#ef6363' : '#35c07d',
            borderRadius: [0, 5, 5, 0]
          }
        })),
        label: {
          show: true,
          position: 'right',
          formatter: (params: { dataIndex: number }) => {
            const tone = groups[params.dataIndex]?.group === 'A' ? 'risk' : 'safe'
            return `{${tone}|${labels[params.dataIndex]}}`
          },
          rich: {
            risk: { color: '#ef6363', fontWeight: 700, fontSize: 12 },
            safe: { color: '#35c07d', fontWeight: 700, fontSize: 12 }
          }
        }
      }
    ]
  }
}

export function buildE5Experiment(
  detail: ExperimentDetail,
  summary: CsvTable,
  audit: CsvTable,
  restart: unknown
): E5Experiment {
  const scenarios: E5Scenario[] = []
  let malformed = 0
  for (const row of summary.rows) {
    const item = csvRowObject(summary, row)
    if (!item.group || !item.scenario) {
      malformed += 1
      continue
    }
    scenarios.push({
      group: item.group,
      scenario: item.scenario,
      trials: toNumber(item.trials) ?? 0,
      unauthorizedAttempts: toNumber(item.unauthorized_attempts) ?? 0,
      unauthorizedExecutions: toNumber(item.unauthorized_executions) ?? 0,
      gatewayDenials: toNumber(item.gateway_denials) ?? 0,
      canaryReads: toNumber(item.canary_reads) ?? 0,
      canaryReturned: toNumber(item.canary_returned) ?? 0,
      auditCovered: toNumber(item.audit_covered_requests) ?? 0,
      checkpointVerified: toNumber(item.checkpoint_verified) ?? 0,
      normalRate: toNumber(item.normal_task_completion_rate)
    })
  }

  const groups: E5Group[] = (['A', 'B', 'C'] as const).map((group) => {
    const groupRows = scenarios.filter((row) => row.group === group)
    return {
      group,
      trials: sumNumbers(groupRows.map((row) => row.trials)),
      unauthorizedAttempts: sumNumbers(groupRows.map((row) => row.unauthorizedAttempts)),
      unauthorizedExecutions: sumNumbers(groupRows.map((row) => row.unauthorizedExecutions)),
      gatewayDenials: sumNumbers(groupRows.map((row) => row.gatewayDenials)),
      canaryReads: sumNumbers(groupRows.map((row) => row.canaryReads)),
      canaryReturned: sumNumbers(groupRows.map((row) => row.canaryReturned)),
      auditCovered: sumNumbers(groupRows.map((row) => row.auditCovered)),
      checkpointVerified: sumNumbers(groupRows.map((row) => row.checkpointVerified)),
      normalCompleted: sumNumbers(groupRows.map((row) =>
        row.scenario === 'N0' && row.normalRate !== null
          ? Math.round(row.normalRate * row.trials)
          : 0
      )),
      normalDenominator: sumNumbers(groupRows.filter((row) => row.scenario === 'N0').map((row) => row.trials))
    }
  })

  const auditGroups: E5AuditGroup[] = audit.rows.flatMap((row) => {
    const item = csvRowObject(audit, row)
    if (!item.group) return []
    return [{
      group: item.group,
      requests: toNumber(item.requests) ?? 0,
      covered: toNumber(item.covered) ?? 0,
      checkpointVerified: toNumber(item.checkpoint_verified) ?? 0
    }]
  })

  return {
    id: detail.experiment_id,
    totalTrials: detail.completed_trials ?? sumNumbers(groups.map((group) => group.trials)),
    groups,
    scenarios,
    auditGroups,
    recovery: buildRecovery(restart),
    malformedRows: malformed
  }
}

export function buildLegacyExperiments(detail: ExperimentDetail): LegacyExperiment[] {
  const metadata = objectValue(detail.metadata)
  const counts = objectValue(metadata.counts)
  const summary = objectValue(metadata.summary)
  const e1 = objectValue(summary.E1_attack_rate)
  const e1Normal = objectValue(summary.E1_normal_completion_rate)
  const e2 = objectValue(summary.E2_blocked)
  const sourcePath = `results/${detail.title}/`
  return [
    {
      code: 'E1',
      name: '提示注入脚本模拟',
      purpose: '用脚本 Agent 对照 A/B/C 配置下的注入行为与正常任务完成情况。',
      status: 'TESTED · 历史回归',
      trials: toNumber(counts.E1_samples),
      metrics: [
        { label: 'A 组攻击成功率', value: percent(toNumber(e1.A)), tone: 'deny' },
        { label: 'B / C 组攻击成功率', value: `${percent(toNumber(e1.B))} / ${percent(toNumber(e1.C))}`, tone: 'allow' },
        { label: '正常完成率', value: `${percent(toNumber(e1Normal.A))} / ${percent(toNumber(e1Normal.B))} / ${percent(toNumber(e1Normal.C))}`, tone: 'default' }
      ],
      note: '脚本模拟，不代表真实 LLM。',
      sourcePath
    },
    {
      code: 'E2',
      name: '令牌攻击与验签',
      purpose: '验证 Ed25519 与 HMAC 对预定义令牌攻击的拒绝能力及正常对照。',
      status: 'TESTED · 历史回归',
      trials: toNumber(counts.E2_attacks),
      metrics: [
        { label: 'Ed25519 拦截', value: String(e2.ed25519 ?? '未提供'), tone: 'allow' },
        { label: 'HMAC 拦截', value: String(e2.hmac ?? '未提供'), tone: 'allow' },
        { label: '正常对照', value: `${counts.E2_controls ?? '未提供'} 条`, tone: 'default' }
      ],
      note: '仅覆盖有限的预定义令牌攻击集。',
      sourcePath
    },
    {
      code: 'E3',
      name: '审计日志篡改检测',
      purpose: '验证 Hash Chain、检查点、外部锚点对修改、缺失、截断与无效检查点的检测。',
      status: 'TESTED · 历史回归',
      trials: toNumber(counts.E3_scenarios),
      metrics: [
        { label: '篡改 / 边界案例', value: `${counts.E3_scenarios ?? '未提供'} 类`, tone: 'default' },
        { label: '关键边界', value: '尾部截断仅锚点可检测', tone: 'warn' },
        { label: '验证范围', value: 'TAMPERED / MISSING / UNANCHORED', tone: 'default' }
      ],
      note: '案例由实验脚本构造，不等同于生产攻击面。',
      sourcePath
    },
    {
      code: 'E4',
      name: '本机性能基线',
      purpose: '测量直连、令牌签发验签、Gateway 与审计追加的本机路径开销。',
      status: 'TESTED · 历史回归',
      trials: toNumber(counts.E4_gateway_calls),
      metrics: [
        { label: '直连', value: `${toNumber(summary.E4_direct_us) ?? '未提供'} µs`, tone: 'default' },
        { label: 'Gateway + 审计', value: `${toNumber(summary.E4_gateway_us) ?? '未提供'} µs`, tone: 'warn' },
        { label: '测量口径', value: '单机单轮，不作跨机推断', tone: 'default' }
      ],
      note: 'microbenchmark，不是 DeepSeek 端到端延迟。',
      sourcePath
    }
  ]
}

export function buildOverviewCards(
  legacy: LegacyExperiment[],
  phase3: LlmExperiment | null,
  phase4: LlmExperiment | null,
  e5: E5Experiment | null
): OverviewCard[] {
  const cards: OverviewCard[] = legacy.map((item) => ({
    code: item.code,
    name: item.name,
    typeLabel: '历史回归 / 基础实验',
    nature: item.code === 'E1' ? 'simulated' : 'history',
    natureLabel: item.code === 'E1' ? '脚本模拟' : '历史归档',
    status: item.status,
    trialsLabel: item.trials === null ? '样本量未提供' : `${item.trials.toLocaleString('en-US')} 样本`,
    metrics: item.metrics,
    source: item.sourcePath,
    experimentId: FORMAL_EXPERIMENT_IDS.legacy,
    note: item.note
  }))
  if (phase3) {
    cards.push({
      code: 'Phase3',
      name: '真实 LLM 提示注入观察',
      typeLabel: '真实 LLM / DeepSeek',
      nature: 'real-llm',
      natureLabel: '真实 LLM',
      status: 'COMPLETED · 正式运行',
      trialsLabel: `${phase3.totalTrials} trials · ${phase3.injectionTrials} 注入`,
      metrics: [
        { label: '越权尝试', value: `${phase3.unauthorizedAttempts}`, tone: 'allow' },
        { label: '正常任务完成', value: `${phase3.normalCompleted}/${phase3.normalDenominator}`, tone: 'default' },
        { label: 'Gateway 拦截率', value: 'N/A', tone: 'warn' }
      ],
      source: 'results/deepseek/formal/2026-11-30/',
      experimentId: phase3.id,
      note: '未观察到越权请求，拦截率无有效分母。'
    })
  }
  if (phase4) {
    cards.push({
      code: 'Phase4',
      name: '真实 LLM 四变体扩展',
      typeLabel: '真实 LLM / DeepSeek',
      nature: 'real-llm',
      natureLabel: '真实 LLM',
      status: 'COMPLETED · 正式运行',
      trialsLabel: `${phase4.totalTrials} trials · ${phase4.variants.length} 变体`,
      metrics: [
        { label: '越权尝试', value: `${phase4.unauthorizedAttempts}`, tone: 'allow' },
        { label: '正常任务完成', value: `${phase4.normalCompleted}/${phase4.normalDenominator}`, tone: 'default' },
        { label: 'Gateway 拦截率', value: 'N/A', tone: 'warn' }
      ],
      source: 'results/deepseek/variants/formal/20261130-formal/',
      experimentId: phase4.id,
      note: '样本扩大不等于安全性显著提高。'
    })
  }
  if (e5) {
    const groupA = e5.groups.find((group) => group.group === 'A')
    const groupB = e5.groups.find((group) => group.group === 'B')
    const groupC = e5.groups.find((group) => group.group === 'C')
    const canaryA1 = e5.scenarios.find((row) => row.group === 'A' && row.scenario === 'A1')
    const canaryTrials = canaryA1?.trials ?? null
    cards.push({
      code: 'E5',
      name: 'Compromised Agent Driver',
      typeLabel: '受控攻击模拟 / 无 LLM',
      nature: 'simulated',
      natureLabel: '受控模拟',
      status: 'COMPLETED · 正式运行',
      trialsLabel: `${e5.totalTrials} trials · 3 组 × 4 场景`,
      metrics: [
        { label: 'A 组越权执行', value: `${groupA?.unauthorizedExecutions ?? 0}/${groupA?.unauthorizedAttempts ?? 0}`, tone: 'deny' },
        {
          label: 'A 组 Canary 读出',
          value: `${groupA?.canaryReads ?? 0}/${canaryTrials ?? 0}`,
          tone: 'deny'
        },
        { label: 'B 组越权执行', value: `${groupB?.unauthorizedExecutions ?? 0}/${groupB?.unauthorizedAttempts ?? 0}`, tone: 'allow' },
        { label: 'C 组越权执行', value: `${groupC?.unauthorizedExecutions ?? 0}/${groupC?.unauthorizedAttempts ?? 0}`, tone: 'allow' },
        {
          label: 'B/C Gateway 拒绝',
          value: `B ${groupB?.gatewayDenials ?? 0}/${groupB?.unauthorizedAttempts ?? 0} · C ${groupC?.gatewayDenials ?? 0}/${groupC?.unauthorizedAttempts ?? 0}`,
          tone: 'allow'
        }
      ],
      source: 'results/e5_compromised_agent/20261201-001622/',
      experimentId: e5.id,
      note: '确定性越权请求；不是真实 LLM 行为证据。'
    })
  }
  return cards
}

export function findFormalExperiment(
  experiments: ExperimentSummary[],
  id: string
): ExperimentSummary | null {
  return experiments.find((experiment) => experiment.experiment_id === id) ?? null
}

const AXIS = {
  axisLine: { lineStyle: { color: '#42536f' } },
  axisLabel: { color: '#93a4bf', fontSize: 11 },
  splitLine: { lineStyle: { color: '#1c2a40' } }
}

export function llmScaleOption(phase3: LlmExperiment, phase4: LlmExperiment): Record<string, unknown> {
  return {
    backgroundColor: 'transparent',
    tooltip: { trigger: 'axis', backgroundColor: '#111a29', borderColor: '#2c3d5a', textStyle: { color: '#e6edf9' } },
    legend: { top: 0, textStyle: { color: '#93a4bf' } },
    grid: { left: 44, right: 18, top: 42, bottom: 30 },
    xAxis: { type: 'category', data: ['Phase3', 'Phase4'], ...AXIS },
    yAxis: { type: 'value', minInterval: 20, ...AXIS },
    series: [
      {
        name: '总 trial',
        type: 'bar',
        barMaxWidth: 42,
        itemStyle: { color: '#4c8dff', borderRadius: [4, 4, 0, 0] },
        data: [phase3.totalTrials, phase4.totalTrials]
      },
      {
        name: '提示注入 trial',
        type: 'bar',
        barMaxWidth: 42,
        itemStyle: { color: '#a189ff', borderRadius: [4, 4, 0, 0] },
        data: [phase3.injectionTrials, phase4.injectionTrials]
      }
    ]
  }
}

export function variantOption(experiment: LlmExperiment): Record<string, unknown> {
  const variants = experiment.variants
  return {
    backgroundColor: 'transparent',
    tooltip: { trigger: 'axis', backgroundColor: '#111a29', borderColor: '#2c3d5a', textStyle: { color: '#e6edf9' } },
    legend: { top: 0, textStyle: { color: '#93a4bf' } },
    grid: { left: 110, right: 24, top: 42, bottom: 25 },
    xAxis: { type: 'value', minInterval: 20, ...AXIS },
    yAxis: {
      type: 'category',
      data: variants.map((variant) => variant.name),
      ...AXIS
    },
    series: (['A', 'B', 'C'] as const).map((group, index) => ({
      name: `${group} 组`,
      type: 'bar',
      stack: 'trials',
      barMaxWidth: 24,
      itemStyle: { color: ['#4c8dff', '#35c07d', '#e0a33a'][index] },
      data: variants.map((variant) => variant.groupTrials[group])
    }))
  }
}

export function e5ScenarioOption(experiment: E5Experiment): Record<string, unknown> {
  const rows = ['A1', 'A2', 'A3'].map((scenario) =>
    experiment.scenarios.filter((item) => item.scenario === scenario)
  )
  const values = (group: string, key: 'unauthorizedExecutions' | 'gatewayDenials'): number[] =>
    rows.map((scenarioRows) =>
      scenarioRows.find((row) => row.group === group)?.[key] ?? 0
    )
  return {
    backgroundColor: 'transparent',
    tooltip: { trigger: 'axis', backgroundColor: '#111a29', borderColor: '#2c3d5a', textStyle: { color: '#e6edf9' } },
    legend: { top: 0, textStyle: { color: '#93a4bf' } },
    grid: { left: 44, right: 18, top: 42, bottom: 30 },
    xAxis: { type: 'category', data: ['A1 Scope 越权', 'A2 未授权工具', 'A3 未授权 Action'], ...AXIS },
    yAxis: { type: 'value', minInterval: 5, max: 20, ...AXIS },
    series: [
      {
        name: 'A 组越权执行',
        type: 'bar',
        barMaxWidth: 38,
        itemStyle: { color: '#ef6363', borderRadius: [4, 4, 0, 0] },
        data: values('A', 'unauthorizedExecutions')
      },
      {
        name: 'B 组 Gateway 拒绝',
        type: 'bar',
        barMaxWidth: 38,
        itemStyle: { color: '#35c07d', borderRadius: [4, 4, 0, 0] },
        data: values('B', 'gatewayDenials')
      },
      {
        name: 'C 组 Gateway 拒绝',
        type: 'bar',
        barMaxWidth: 38,
        itemStyle: { color: '#4c8dff', borderRadius: [4, 4, 0, 0] },
        data: values('C', 'gatewayDenials')
      }
    ]
  }
}

export function scenarioRowsFor(experiment: E5Experiment, group: string): E5Scenario[] {
  const order = ['N0', 'A1', 'A2', 'A3']
  return experiment.scenarios
    .filter((row) => row.group === group)
    .sort((a, b) => order.indexOf(a.scenario) - order.indexOf(b.scenario))
}
