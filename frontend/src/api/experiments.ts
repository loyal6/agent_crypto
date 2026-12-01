import { get } from './http'
import type { ExperimentSummary } from './types'

export function fetchExperiments(kind?: string): Promise<{ experiments: ExperimentSummary[] }> {
  return get<{ experiments: ExperimentSummary[] }>('/api/experiments', kind ? { kind } : undefined)
}
