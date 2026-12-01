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
