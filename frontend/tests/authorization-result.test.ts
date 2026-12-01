import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import AuthorizationResult from '@/components/authorization/AuthorizationResult.vue'
import type { GatewayEnvelope } from '@/api/authorization'

const collapseStub = { template: '<div class="collapse-stub"><slot /></div>' }
const collapseItemStub = {
  props: ['title'],
  template: '<div class="collapse-item-stub"><span>{{ title }}</span><slot /></div>'
}
const statusStub = { props: ['status'], template: '<span class="status-stub">{{ status }}</span>' }

function mountResult(props: Record<string, unknown>) {
  return mount(AuthorizationResult, {
    props: {
      ready: true,
      envelope: null,
      outcome: 'IDLE',
      authorized: false,
      error: null,
      stale: false,
      ...props
    },
    global: {
      stubs: {
        ElCollapse: collapseStub,
        ElCollapseItem: collapseItemStub,
        StatusTag: statusStub
      }
    }
  })
}

function envelope(
  ok: boolean,
  executionStatus: string,
  result: unknown,
  code: string | null = null,
  message = ''
): GatewayEnvelope {
  return {
    ok,
    data: {
      request_id: 'tool-request',
      execution_status: executionStatus,
      executed: executionStatus !== 'DENIED' && executionStatus !== 'FAILED',
      result
    },
    error: code ? { code, message, request_id: 'http-request' } : null,
    request_id: 'http-request'
  }
}

describe('AuthorizationResult', () => {
  it('makes a real successful tool result the visual focus', () => {
    const wrapper = mountResult({
      envelope: envelope(true, 'EXECUTED', '2026 年第三季度销售报告：总体增长 8%。'),
      outcome: 'EXECUTED',
      authorized: true
    })
    expect(wrapper.text()).toContain('授权通过，工具执行成功')
    expect(wrapper.text()).toContain('授权 · 通过')
    expect(wrapper.text()).toContain('执行 · 执行成功')
    expect(wrapper.find('.tool-output').text()).toBe('2026 年第三季度销售报告：总体增长 8%。')
    expect(wrapper.text()).not.toContain('授权拒绝')
  })

  it('keeps a denied request separate from execution failure', () => {
    const wrapper = mountResult({
      envelope: envelope(false, 'DENIED', null, 'AUTH_SCOPE_DENIED', 'path out of scope'),
      outcome: 'DENIED',
      authorized: false
    })
    expect(wrapper.text()).toContain('授权拒绝')
    expect(wrapper.text()).toContain('授权 · 拒绝')
    expect(wrapper.text()).toContain('执行 · 未执行')
    expect(wrapper.text()).toContain('path out of scope')
    expect(wrapper.text()).not.toContain('工具执行失败')
    expect(wrapper.find('.tool-output').exists()).toBe(false)
  })

  it('shows granted-but-failed as authorization passed and execution failed', () => {
    const wrapper = mountResult({
      envelope: envelope(false, 'FAILED', null, 'TOOL_EXECUTION_FAILED', 'tool error: missing body'),
      outcome: 'FAILED',
      authorized: true
    })
    expect(wrapper.text()).toContain('授权通过，但工具执行失败')
    expect(wrapper.text()).toContain('授权 · 通过')
    expect(wrapper.text()).toContain('执行 · 执行失败')
    expect(wrapper.text()).toContain('tool error: missing body')
    expect(wrapper.text()).not.toContain('授权 · 拒绝')
    expect(wrapper.find('.result-hero h3').text()).toBe('授权通过，但工具执行失败')
    expect(wrapper.find('.tool-output').exists()).toBe(false)
  })

  it('does not infer a decision when the request itself fails', () => {
    const wrapper = mountResult({
      outcome: 'ERROR',
      error: { code: 'NETWORK_ERROR', message: '无法连接后端' }
    })
    expect(wrapper.text()).toContain('API 请求失败')
    expect(wrapper.text()).toContain('授权 · 未判定')
    expect(wrapper.text()).toContain('无法连接后端')
  })

  it('reports an unknown execution outcome without calling it success or failure', () => {
    const wrapper = mountResult({
      envelope: envelope(false, 'OUTCOME_UNKNOWN', null, 'OUTCOME_UNKNOWN', 'execution result unknown'),
      outcome: 'UNKNOWN',
      authorized: true
    })
    expect(wrapper.text()).toContain('执行结果未知')
    expect(wrapper.text()).toContain('授权 · 通过')
    expect(wrapper.text()).toContain('执行 · 结果未知')
    expect(wrapper.text()).toContain('无法确认工具是否完成执行')
    expect(wrapper.text()).not.toContain('执行 · 执行成功')
    expect(wrapper.text()).not.toContain('执行 · 执行失败')
    expect(wrapper.find('.tool-output').exists()).toBe(false)
  })

  it('shows an honest idle state and keeps technical details available', () => {
    const idle = mountResult({})
    expect(idle.text()).toContain('等待一次 Gateway 调用')

    const executed = mountResult({
      envelope: envelope(true, 'EXECUTED', 'report body'),
      outcome: 'EXECUTED',
      authorized: true
    })
    expect(executed.text()).toContain('技术详情：request_id 与原始响应')
    expect(executed.text()).toContain('tool-request')
    expect(executed.find('.raw-block').text()).toContain('"execution_status": "EXECUTED"')
  })

  it('renders an in-progress state without showing an older result', () => {
    const wrapper = mountResult({
      loading: true,
      envelope: envelope(true, 'EXECUTED', 'old result'),
      outcome: 'EXECUTED',
      authorized: true
    })
    expect(wrapper.text()).toContain('GATEWAY REQUEST IN PROGRESS')
    expect(wrapper.text()).toContain('正在提交工具调用请求')
    expect(wrapper.find('.tool-output').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('old result')
  })

  it('shows request context and emits the real tool output for copy/retry', async () => {
    const wrapper = mountResult({
      envelope: envelope(true, 'EXECUTED', '真实读取结果'),
      outcome: 'EXECUTED',
      authorized: true,
      tool: 'read_file',
      action: 'read'
    })

    expect(wrapper.find('.result-context').text()).toContain('read_file')
    expect(wrapper.find('.result-context').text()).toContain('tool-request')

    const buttons = wrapper.findAll('.result-action')
    await buttons[0].trigger('click')
    expect(wrapper.emitted('copy')?.[0]).toEqual(['真实读取结果', '工具输出'])

    await buttons[1].trigger('click')
    expect(wrapper.emitted('retry')).toHaveLength(1)
  })
})
