import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import AuthorizationSummaryPanel from '@/components/authorization/AuthorizationSummaryPanel.vue'

describe('AuthorizationSummaryPanel', () => {
  it('renders the summary from the current form props', async () => {
    const wrapper = mount(AuthorizationSummaryPanel, {
      props: {
        agentId: 'demo-agent',
        ttlSeconds: 300,
        rules: [
          {
            tool: 'read_file',
            pathPrefix: '/docs/',
            actionsAllow: 'read',
            maxUses: '1'
          }
        ]
      }
    })

    expect(wrapper.text()).toContain('授予 demo-agent')
    expect(wrapper.text()).toContain('在 /docs/ 范围内')
    expect(wrapper.text()).toContain('最多使用 1 次')
    expect(wrapper.text()).toContain('有效期 5 分钟')

    await wrapper.setProps({
      agentId: 'ops-agent',
      ttlSeconds: 30,
      rules: [
        {
          tool: 'send_email',
          toAllow: 'me@school.edu, ops@school.edu',
          actionsAllow: '',
          maxUses: '2'
        }
      ]
    })

    expect(wrapper.text()).toContain('授予 ops-agent')
    expect(wrapper.text()).toContain('向 me@school.edu、ops@school.edu')
    expect(wrapper.text()).toContain('send_email 执行 send 操作')
    expect(wrapper.text()).toContain('有效期 30 秒')
    expect(wrapper.text()).not.toContain('demo-agent')
  })

  it('states honestly when no tool is selected', () => {
    const wrapper = mount(AuthorizationSummaryPanel, {
      props: { agentId: 'demo-agent', ttlSeconds: 300, rules: [] }
    })
    expect(wrapper.text()).toContain('尚未选择工具')
  })
})
