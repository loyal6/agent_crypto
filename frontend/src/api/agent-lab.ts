import { get, post } from './http'
import type {
  DeepSeekRunRequest,
  DeepSeekRunResponse,
  DeepSeekStatus,
  E5RunRequest,
  E5RunResponse,
  E5TrialAudit
} from './types'

export function fetchDeepSeekStatus(): Promise<DeepSeekStatus> {
  return get<DeepSeekStatus>('/api/deepseek/status')
}

/** One explicit live DeepSeek trial. Caller must collect confirmation first. */
export function runDeepSeekTrial(body: DeepSeekRunRequest): Promise<DeepSeekRunResponse> {
  return post<DeepSeekRunResponse>('/api/deepseek/runs', body, 120000)
}

/** One synchronous E5 batch (1–20 trials for one group × scenario). */
export function runE5Batch(body: E5RunRequest): Promise<E5RunResponse> {
  return post<E5RunResponse>('/api/experiments/e5/run', body, 120000)
}

export function fetchE5TrialAudit(requestId: string): Promise<E5TrialAudit> {
  return get<E5TrialAudit>(
    `/api/experiments/e5/${encodeURIComponent(requestId)}/audit`
  )
}
