import { downloadBlob, get, saveBlob } from './http'
import type {
  ExperimentDetail,
  ExperimentFileContent,
  ExperimentSummary,
  ResultGroup
} from './types'

export function fetchExperiments(kind?: string): Promise<{ experiments: ExperimentSummary[] }> {
  return get<{ experiments: ExperimentSummary[] }>('/api/experiments', kind ? { kind } : undefined)
}

export function fetchExperimentDetail(experimentId: string): Promise<ExperimentDetail> {
  return get<ExperimentDetail>(`/api/experiments/${encodeURIComponent(experimentId)}`)
}

export function fetchExperimentFile(
  experimentId: string,
  path: string
): Promise<ExperimentFileContent> {
  return get<ExperimentFileContent>(
    `/api/experiments/${encodeURIComponent(experimentId)}/file`,
    { path }
  )
}

export function fetchResults(): Promise<{ results: ResultGroup[] }> {
  return get<{ results: ResultGroup[] }>('/api/results')
}

export async function exportResultGroup(resultId: string): Promise<void> {
  const { blob, filename } = await downloadBlob(
    `/api/results/${encodeURIComponent(resultId)}/export`,
    180000
  )
  saveBlob(blob, filename || `${resultId}.zip`)
}
