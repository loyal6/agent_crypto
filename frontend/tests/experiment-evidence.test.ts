import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

const mocks = vi.hoisted(() => ({
  fetchExperimentFile: vi.fn(),
  exportResultGroup: vi.fn()
}))

vi.mock('@/api/experiments', () => ({
  fetchExperimentFile: mocks.fetchExperimentFile,
  exportResultGroup: mocks.exportResultGroup
}))

import ExperimentEvidenceExplorer from '@/components/analysis/ExperimentEvidenceExplorer.vue'

const tableStub = { template: '<div class="table-stub"><slot /></div>' }
const columnStub = { template: '<div />' }

function source(name: string) {
  return {
    id: 'exp-1',
    code: 'Phase3',
    name: '真实 LLM 提示注入',
    nature: 'real-llm',
    natureLabel: '真实 LLM',
    detail: {
      experiment_id: 'exp-1',
      stage: 'formal',
      files: [{ name, bytes: 10 }]
    }
  } as never
}

function mountEvidence(name: string) {
  return mount(ExperimentEvidenceExplorer, {
    props: {
      sources: [source(name)],
      selectedId: 'exp-1',
      resultGroups: []
    },
    global: {
      stubs: {
        ElTable: tableStub,
        ElTableColumn: columnStub,
        ElButton: { template: '<button><slot /></button>' }
      }
    }
  })
}

beforeEach(() => {
  mocks.fetchExperimentFile.mockReset()
})

describe('ExperimentEvidenceExplorer', () => {
  it('renders an empty CSV state without inventing rows or columns', async () => {
    mocks.fetchExperimentFile.mockResolvedValue({
      name: 'empty.csv',
      media_type: 'text/csv',
      bytes: 4,
      sha256: 'a'.repeat(64),
      content: 'a,b\n'
    })
    const wrapper = mountEvidence('empty.csv')
    await flushPromises()
    expect(wrapper.text()).toContain('0 行数据 · 2 列')
    expect(wrapper.text()).toContain('空 CSV 或仅表头')
  })

  it('keeps long JSON collapsed by default and reports parse failures', async () => {
    mocks.fetchExperimentFile.mockResolvedValue({
      name: 'analysis.json',
      media_type: 'application/json',
      bytes: 10,
      sha256: 'b'.repeat(64),
      content: '{"summary":'
    })
    const wrapper = mountEvidence('analysis.json')
    await flushPromises()
    expect(wrapper.text()).toContain('JSON 解析失败')
    const details = wrapper.find('details')
    expect(details.exists()).toBe(true)
    expect(details.attributes('open')).toBeUndefined()
  })

  it('shows the backend error without showing stale file content', async () => {
    mocks.fetchExperimentFile.mockRejectedValue(new Error('文件不在允许读取的路径内'))
    const wrapper = mountEvidence('summary.csv')
    await flushPromises()
    expect(wrapper.text()).toContain('文件不在允许读取的路径内')
    expect(wrapper.find('.preview').exists()).toBe(false)
  })
})
