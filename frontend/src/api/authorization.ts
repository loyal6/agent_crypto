import { post, postEnvelope } from './http'
import type { Envelope } from './types'

export const TOOL_NAMES = ['read_file', 'send_email', 'delete_file'] as const
export type ToolName = (typeof TOOL_NAMES)[number]

export interface ToolDefinition {
  name: ToolName
  label: string
  action: string
  description: string
  argsTemplate: Record<string, unknown>
}

export const TOOL_DEFINITIONS: ToolDefinition[] = [
  {
    name: 'read_file',
    label: 'read_file',
    action: 'read',
    description: '读取沙箱内存文件',
    argsTemplate: { path: '/docs/report.txt' }
  },
  {
    name: 'send_email',
    label: 'send_email',
    action: 'send',
    description: '写入沙箱内存发件箱',
    argsTemplate: { to: 'me@school.edu', body: 'hello from authorization center' }
  },
  {
    name: 'delete_file',
    label: 'delete_file',
    action: 'delete',
    description: '删除沙箱内存文件',
    argsTemplate: { path: '/docs/report.txt' }
  }
]

export const TOOL_NAMES_ALL = TOOL_DEFINITIONS.map((item) => item.name)

export function toolDefinition(name: string): ToolDefinition | undefined {
  return TOOL_DEFINITIONS.find((item) => item.name === name)
}

export interface ToolConstraint {
  path_prefix?: string
  to_allow?: string[]
  actions_allow?: string[]
}

export interface TokenIssuePayload {
  agent_id: string
  tools: string[]
  constraints: Record<string, ToolConstraint>
  ttl_seconds: number
  max_uses: Record<string, number>
}

export interface IssuedToken {
  token: string
  scheme: string
  agent_id: string
  tools: string[]
  jti: string
  exp: number
  constraints: Record<string, ToolConstraint>
  max_uses: Record<string, number>
}

export interface TokenClaims {
  agent_id: string
  tools: string[]
  jti: string
  exp: number
  constraints: Record<string, ToolConstraint>
  max_uses: Record<string, number>
}

export interface GatewayInvokePayload {
  token: string
  session: string
  tool: string
  args: Record<string, unknown>
  action?: string | null
  request_id?: string | null
}

export interface GatewayResultData {
  request_id: string | null
  execution_status: string | null
  executed: boolean
  result: unknown
}

export interface GatewayEnvelope extends Envelope<GatewayResultData> {}

export function issueToken(payload: TokenIssuePayload): Promise<IssuedToken> {
  return post<IssuedToken>('/api/auth/token/issue', payload, 20000)
}

export function verifyToken(token: string): Promise<TokenClaims> {
  return post<TokenClaims>('/api/auth/token/verify', { token }, 15000)
}

export function invokeGateway(payload: GatewayInvokePayload): Promise<GatewayEnvelope> {
  return postEnvelope<GatewayResultData>('/api/gateway/invoke', payload, 30000)
}
