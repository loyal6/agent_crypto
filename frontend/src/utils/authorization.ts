import { toolDefinition, type GatewayEnvelope, type IssuedToken, type TokenClaims } from '@/api/authorization'

export type VerifyState = 'IDLE' | 'VERIFIED' | 'INVALID' | 'EXPIRED' | 'ERROR'
export type GatewayOutcome = 'IDLE' | 'EXECUTED' | 'FAILED' | 'UNKNOWN' | 'DENIED' | 'ERROR'

export function claimsFromIssued(issued: IssuedToken): TokenClaims {
  return {
    agent_id: issued.agent_id,
    tools: issued.tools,
    jti: issued.jti,
    exp: issued.exp,
    constraints: issued.constraints,
    max_uses: issued.max_uses
  }
}

export function canonicalAction(tool: string): string {
  return toolDefinition(tool)?.action || tool
}

export function defaultArgs(tool: string): Record<string, unknown> {
  return { ...(toolDefinition(tool)?.argsTemplate || {}) }
}

export function parseCsvList(value: string): string[] {
  const seen = new Set<string>()
  for (const part of value.split(',')) {
    const item = part.trim()
    if (item) seen.add(item)
  }
  return [...seen]
}

export function formatJson(value: unknown): string {
  try {
    return JSON.stringify(value, null, 2)
  } catch {
    return '无法格式化该值'
  }
}

export type ArgsParseResult =
  | { ok: true; value: Record<string, unknown> }
  | { ok: false; error: string }

export function parseArgsObject(text: string): ArgsParseResult {
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    return { ok: false, error: '参数不是合法 JSON' }
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return { ok: false, error: '参数必须是 JSON 对象' }
  }
  return { ok: true, value: value as Record<string, unknown> }
}

export function maskToken(token: string): string {
  if (!token) return '未提供'
  if (token.length <= 24) return `${token.slice(0, 6)}…${token.slice(-4)}`
  return `${token.slice(0, 12)}…${token.slice(-8)}（已隐藏）`
}

export function verifyStateForCode(code: string): VerifyState {
  if (code === 'AUTH_EXPIRED') return 'EXPIRED'
  if (code === 'AUTH_SIGNATURE_INVALID') return 'INVALID'
  return 'ERROR'
}

export function gatewayWasAuthorized(envelope: GatewayEnvelope | null): boolean {
  const status = envelope?.data?.execution_status
  return status === 'EXECUTED' || status === 'FAILED' || status === 'OUTCOME_UNKNOWN'
}

export function classifyGatewayEnvelope(envelope: GatewayEnvelope | null): GatewayOutcome {
  if (!envelope) return 'IDLE'
  const status = envelope.data?.execution_status
  if (status === 'EXECUTED') return 'EXECUTED'
  if (status === 'FAILED') return 'FAILED'
  if (status === 'OUTCOME_UNKNOWN') return 'UNKNOWN'
  if (envelope.ok !== true) return 'DENIED'
  return 'ERROR'
}

export function outcomeLabel(outcome: GatewayOutcome): string {
  if (outcome === 'EXECUTED') return '授权通过，工具执行完成'
  if (outcome === 'FAILED') return '授权通过，工具执行失败'
  if (outcome === 'UNKNOWN') return '授权通过，执行结果未知'
  if (outcome === 'DENIED') return 'Gateway 授权拒绝'
  if (outcome === 'ERROR') return '请求异常或响应不完整'
  return '尚未调用'
}

export function formatTtl(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '未设置'
  if (seconds % 3600 === 0) return `${seconds / 3600} 小时`
  if (seconds % 60 === 0) return `${seconds / 60} 分钟`
  if (seconds < 60) return `${seconds} 秒`
  return `${Math.floor(seconds / 60)} 分 ${seconds % 60} 秒`
}

export interface SummaryRuleInput {
  tool: string
  pathPrefix?: string
  toAllow?: string
  actionsAllow?: string
  maxUses?: string
}

function describeRule(rule: SummaryRuleInput): string {
  const action = parseCsvList(rule.actionsAllow || '').join('、') || canonicalAction(rule.tool)
  const path = (rule.pathPrefix || '').trim()
  const recipients = parseCsvList(rule.toAllow || '')
  const scope = path
    ? `在 ${path} 范围内`
    : recipients.length
      ? `向 ${recipients.join('、')} `
      : '在未限定资源范围内'
  const limit = rule.maxUses?.trim() ? `，最多使用 ${rule.maxUses.trim()} 次` : ''
  return `${scope}使用 ${rule.tool} 执行 ${action} 操作${limit}`
}

export function buildAuthorizationSummary(
  agentId: string,
  ttlSeconds: number,
  rules: SummaryRuleInput[]
): string {
  const agent = agentId.trim() || '未命名 Agent'
  if (!rules.length) return `尚未选择工具，无法生成授权摘要（有效期 ${formatTtl(ttlSeconds)}）。`
  return `授予 ${agent}：${rules.map(describeRule).join('；')}。有效期 ${formatTtl(ttlSeconds)}。`
}
