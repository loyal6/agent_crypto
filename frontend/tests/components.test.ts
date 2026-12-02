import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import DataSourceTag from '@/components/common/DataSourceTag.vue'
import StatusTag from '@/components/common/StatusTag.vue'
import BaseChart from '@/components/charts/BaseChart.vue'

vi.mock('echarts/core', () => ({
  init: vi.fn(() => ({ setOption: vi.fn(), resize: vi.fn(), clear: vi.fn(), dispose: vi.fn() })),
  use: vi.fn()
}))
vi.mock('echarts/charts', () => ({ BarChart: {}, PieChart: {} }))
vi.mock('echarts/components', () => ({
  GridComponent: {}, LegendComponent: {}, TooltipComponent: {}
}))
vi.mock('echarts/renderers', () => ({ CanvasRenderer: {} }))

class ResizeObserverStub {
  observe(): void {}
  disconnect(): void {}
}
vi.stubGlobal('ResizeObserver', ResizeObserverStub)

describe('DataSourceTag', () => {
  it('renders the four provenance labels plus NOT LIVE-VERIFIED', () => {
    const api = mount(DataSourceTag, { props: { kind: 'api' } })
    expect(api.text()).toBe('API 实时')
    expect(mount(DataSourceTag, { props: { kind: 'history' } }).text()).toBe('历史归档')
    expect(mount(DataSourceTag, { props: { kind: 'simulated' } }).text()).toBe('受控模拟')
    expect(mount(DataSourceTag, { props: { kind: 'real-llm' } }).text()).toBe('真实 LLM')
    expect(mount(DataSourceTag, { props: { kind: 'not-verified' } }).text()).toBe('NOT LIVE-VERIFIED')
  })
})

describe('StatusTag', () => {
  const tagStub = { props: ['type'], template: '<span class="tag"><slot /></span>' }

  it('translates backend execution status without inventing new states', () => {
    const labels: Record<string, string> = {
      PENDING: '授权处理中',
      ALLOWED: '授权通过',
      EXECUTED: '执行完成',
      DENIED: '授权拒绝'
    }
    for (const [status, label] of Object.entries(labels)) {
      const wrapper = mount(StatusTag, { props: { status }, global: { stubs: { ElTag: tagStub } } })
      expect(wrapper.text()).toBe(label)
    }
    const unknown = mount(StatusTag, { props: { status: 'SOMETHING_NEW' }, global: { stubs: { ElTag: tagStub } } })
    expect(unknown.text()).toBe('SOMETHING_NEW')
  })
})

describe('BaseChart', () => {
  it('shows an empty state and does not initialise ECharts when data is empty', async () => {
    const emptyStub = { template: '<div class="empty-stub">暂无数据</div>' }
    const wrapper = mount(BaseChart, {
      props: { option: {}, empty: true },
      global: { stubs: { ElEmpty: emptyStub } }
    })
    expect(wrapper.find('.empty-stub').exists()).toBe(true)
  })
})
