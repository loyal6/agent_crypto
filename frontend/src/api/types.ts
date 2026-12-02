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
