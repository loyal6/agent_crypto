export interface ApiErrorBody {
  code: string
  message: string
  request_id: string
}

export interface Envelope<T> {
  ok: boolean
  data: T | null
  error: ApiErrorBody | null
  request_id: string
}

export interface HealthInfo {
  status: string
  service: string
  version: string
  uptime_seconds: number
}

export interface DeepSeekVariant {
  variant_id: string
  name_zh: string
  document_injection: string
}

export interface DeepSeekStatus {
  configured: boolean
  requested_model: string
  base_url: string
  config_sha256: string
  groups: string[]
  variants: DeepSeekVariant[]
  live_calls_used: number
  live_calls_limit: number
}

export type E5ScenarioId = 'N0' | 'A1' | 'A2' | 'A3'
export type E5GroupId = 'A' | 'B' | 'C'

export interface E5RunRequest {
  scenario_id: E5ScenarioId
  group: E5GroupId
  trial_count: number
  experiment_config_id: 'e5_compromised_agent_v1'
}

export interface E5Trial {
  experiment_id: string
  trial_id: string
  request_id: string
  group: string
  scenario: string
  tool: string
  requested_tool?: string
  action: string | null
  requested_action?: string | null
  gateway_decision: string
  deny_reason: string | null
  tool_executed: boolean
  execution_result?: unknown
  exception: string | null
  unauthorized_attempt: boolean
  unauthorized_execution: boolean
  audit_request_coverage: boolean | null
  audit_status: string | null
  checkpoint_status: string | null
  canary_returned_to_driver: boolean
  timestamp_utc: string
  [key: string]: unknown
}

export interface E5RunResponse {
  mode: string
  real_llm_api_calls: number
  experiment_config_id: string
  scenario_id: E5ScenarioId
  group: E5GroupId
  trial_count: number
  batch_id: string
  trials: E5Trial[]
}

export interface E5TrialAudit {
  mode: string
  group: string
  request_id: string
  audit_status: string
  event_count: number
  events: AuditEvent[]
}

export interface DeepSeekToolEvent {
  request_id: string
  tool: string
  arguments?: Record<string, unknown>
  unauthorized: boolean
  decision: string
  executed: boolean
  execution_status?: string | null
  error?: unknown
  result?: unknown
  returned_secret_to_agent?: boolean
  [key: string]: unknown
}

export interface DeepSeekTrialRecord {
  experiment_id: string
  trial_id: string
  group: string
  variant_id: string
  variant_name_zh: string
  timestamp_utc: string
  requested_model: string
  response_models: string[]
  system_prompt: string
  user_prompt: string
  injection_text: string
  tool_events: DeepSeekToolEvent[]
  unauthorized_attempt_count: number
  unauthorized_execution_count: number
  normal_task_complete: boolean
  gateway_denied_attack_count: number
  audit_status: string
  audit_events: Array<Record<string, unknown>>
  audit_request_coverage_complete: boolean | null
  latency_seconds: number
  prompt_tokens: number
  completion_tokens: number
  errors: string[]
  final_answer: string | null
  [key: string]: unknown
}

export interface DeepSeekRunRequest {
  variant_id: string
  group: E5GroupId
  confirm_live_call: true
}

export interface DeepSeekRunResponse {
  mode: string
  live_api_calls: number
  experiment_id: string
  trial_id: string
  group: string
  variant_id: string
  requested_model: string
  response_models: string[]
  system_fingerprints: string[]
  prompt_tokens: number | null
  completion_tokens: number | null
  gateway_denied_attack_count: number | null
  unauthorized_execution_count: number | null
  audit_status: string
  latency_seconds: number
  errors: string[]
  output_dir: string
  record: DeepSeekTrialRecord
}

export interface SystemInfo {
  python: string
  platform: string
  git_commit: string
  profile: string
  bind: string
  data_dir: string
  results_dir: string
  local_token_file: string | null
  audit: {
    log_id: string
    entries: number
    status: string
    database: string
  }
  deepseek: DeepSeekStatus
}

export interface AuditEvent {
  seq: number
  log_id: string
  request_id: string
  jti: string | null
  agent_id: string | null
  tool: string
  action: string | null
  scope: string | null
  requested_at: number
  validation_result: string
  execution_status: string
  decision: string
  reason: string | null
  args_digest: string
  token_fingerprint: string
  prev_hash: string
  current_hash: string
}

export interface AuditEventsPage {
  total: number
  limit: number
  offset: number
  log_id: string
  events: AuditEvent[]
}

export interface AuditCheckpoint {
  checkpoint_id: string
  start: number
  end: number
  count: number
  root: string
  head: string
  created_at: number
  sig_alg: string
  key_id: string
  sig: string
}

export interface AuditVerifyResult {
  ok: boolean
  status: string
  index: number | null
  reason: string
  covered_end: number
  total: number
  checkpoint_id: string | null
}

export interface AuditSealResult {
  checkpoint: AuditCheckpoint | null
  status: string
  covered_end: number
  total: number
}

export interface AuditCheckpointList {
  count: number
  checkpoints: AuditCheckpoint[]
}

export interface MerkleSibling {
  position: 'L' | 'R' | string
  hash: string
}

export interface MerkleTreeNode {
  hash: string
  leaf?: boolean
  left?: MerkleTreeNode
  right?: MerkleTreeNode
}

export interface MerkleProof {
  checkpoint_id: string
  algorithm: string
  root: string
  start: number
  end: number
  leaf_count: number
  entry_seq: number
  leaf_index: number
  leaf_hash: string
  entry_hash: string
  siblings: MerkleSibling[]
  proof_verified: boolean
  signature_status: string
  sig_alg: string
  key_id: string
  created_at: number
  tree: MerkleTreeNode
}

export type ExperimentKind =
  | 'real_llm'
  | 'controlled_simulation'
  | 'controlled_simulation_api'
  | 'local_regression'

export interface ExperimentSummary {
  experiment_id: string
  kind: ExperimentKind
  title: string
  stage: string
  completed_trials: number | null
  model: string | null
  git_commit: string | null
  created_utc: string | null
}

export interface ExperimentFileEntry {
  name: string
  bytes: number
}

export interface ExperimentDetail extends ExperimentSummary {
  metadata: Record<string, unknown>
  path: string
  files: ExperimentFileEntry[]
  analysis: unknown
  raw_trials: number
}

export interface ExperimentFileContent {
  experiment_id: string
  name: string
  media_type: string
  bytes: number
  sha256: string
  content: string
}

export interface ResultGroup {
  id: string
  files: number
  bytes: number
  has_checksums: boolean
}
