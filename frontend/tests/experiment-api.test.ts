import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  downloadBlob: vi.fn(),
  saveBlob: vi.fn()
}))

vi.mock('@/api/http', () => ({
  get: mocks.get,
  downloadBlob: mocks.downloadBlob,
  saveBlob: mocks.saveBlob
}))

import {
  exportResultGroup,
  fetchExperimentDetail,
  fetchExperimentFile,
  fetchExperiments,
  fetchResults
} from '@/api/experiments'

beforeEach(() => {
  mocks.get.mockReset()
  mocks.downloadBlob.mockReset()
  mocks.saveBlob.mockReset()
})

describe('experiment API service', () => {
  it('uses the existing experiment list endpoint with an optional kind', async () => {
    mocks.get.mockResolvedValue({ experiments: [] })
    await fetchExperiments()
    expect(mocks.get).toHaveBeenCalledWith('/api/experiments', undefined)
    await fetchExperiments('test')
    expect(mocks.get).toHaveBeenLastCalledWith('/api/experiments', { kind: 'test' })
  })

  it('encodes experiment ids and passes the file path as a query', async () => {
    mocks.get.mockResolvedValue({})
    await fetchExperimentDetail('ds/formal 1')
    expect(mocks.get).toHaveBeenCalledWith('/api/experiments/ds%2Fformal%201')
    await fetchExperimentFile('ds/formal 1', 'overhead/summary.json')
    expect(mocks.get).toHaveBeenLastCalledWith(
      '/api/experiments/ds%2Fformal%201/file',
      { path: 'overhead/summary.json' }
    )
  })

  it('lists result groups without reading their contents', async () => {
    mocks.get.mockResolvedValue({ results: [] })
    await fetchResults()
    expect(mocks.get).toHaveBeenCalledWith('/api/results')
  })

  it('downloads a whole result group zip and saves it', async () => {
    const blob = new Blob(['zip'])
    mocks.downloadBlob.mockResolvedValue({ blob, filename: 'deepseek.zip' })
    await exportResultGroup('deepseek')
    expect(mocks.downloadBlob).toHaveBeenCalledWith('/api/results/deepseek/export', 180000)
    expect(mocks.saveBlob).toHaveBeenCalledWith(blob, 'deepseek.zip')
  })
})
