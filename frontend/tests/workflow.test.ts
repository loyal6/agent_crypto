import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import AuthorizationWorkflow from '@/components/authorization/AuthorizationWorkflow.vue'
import { buildWorkflowSteps, canEnterStep, type WorkflowStepInput } from '@/utils/workflow'

function input(overrides: Partial<WorkflowStepInput> = {}): WorkflowStepInput {
  return {
    current: 'configure',
    issued: false,
    configDirty: false,
    issueFailed: false,
    issueAcknowledged: false,
    verifyState: 'IDLE',
    gatewayAccess: false,
    gatewayOutcome: 'IDLE',
    ...overrides
  }
}

function step(steps: ReturnType<typeof buildWorkflowSteps>, key: string) {
  return steps.find((item) => item.key === key)!
}

describe('authorization workflow model', () => {
  it('starts with only the configure node active', () => {
    const steps = buildWorkflowSteps(input())
    expect(steps.map((item) => item.status)).toEqual(['active', 'locked', 'locked', 'locked'])
    expect(canEnterStep(steps, 'configure')).toBe(true)
    expect(canEnterStep(steps, 'issue')).toBe(false)
    expect(canEnterStep(steps, 'verify')).toBe(false)
    expect(canEnterStep(steps, 'gateway')).toBe(false)
  })

  it('moves to issue after a real token is issued', () => {
    const steps = buildWorkflowSteps(input({ issued: true, current: 'issue' }))
    expect(step(steps, 'configure').status).toBe('completed')
    expect(step(steps, 'issue').status).toBe('active')
    expect(step(steps, 'verify').status).toBe('locked')
  })

  it('requires an explicit continue before unlocking verification', () => {
    const before = buildWorkflowSteps(input({ issued: true, current: 'issue' }))
    const after = buildWorkflowSteps(
      input({ issued: true, issueAcknowledged: true, current: 'verify' })
    )
    expect(step(before, 'verify').status).toBe('locked')
    expect(step(after, 'issue').status).toBe('completed')
    expect(step(after, 'verify').status).toBe('active')
  })

  it('unlocks Gateway only after VERIFIED and marks real outcomes', () => {
    const active = buildWorkflowSteps(
      input({
        issued: true,
        issueAcknowledged: true,
        verifyState: 'VERIFIED',
        gatewayAccess: true,
        current: 'gateway'
      })
    )
    expect(step(active, 'verify').status).toBe('completed')
    expect(step(active, 'gateway').status).toBe('active')

    const denied = buildWorkflowSteps(
      input({
        issued: true,
        issueAcknowledged: true,
        verifyState: 'VERIFIED',
        gatewayAccess: true,
        gatewayOutcome: 'DENIED',
        current: 'gateway'
      })
    )
    expect(step(denied, 'gateway').status).toBe('failed')
    expect(step(denied, 'gateway').hint).toBe('授权拒绝')
  })

  it('keeps a failed verification in place but allows a real negative Gateway test', () => {
    const failed = buildWorkflowSteps(
      input({
        issued: true,
        issueAcknowledged: true,
        verifyState: 'INVALID',
        current: 'verify'
      })
    )
    expect(step(failed, 'verify').status).toBe('failed')
    expect(step(failed, 'gateway').status).toBe('locked')

    const negative = buildWorkflowSteps(
      input({
        issued: true,
        issueAcknowledged: true,
        verifyState: 'INVALID',
        gatewayAccess: true,
        current: 'gateway'
      })
    )
    expect(step(negative, 'verify').status).toBe('failed')
    expect(step(negative, 'gateway').status).toBe('active')
    expect(canEnterStep(negative, 'gateway')).toBe(true)
  })

  it('locks the old pipeline after configuration changes or a failed reissue', () => {
    const dirty = buildWorkflowSteps(
      input({ issued: true, configDirty: true, current: 'configure' })
    )
    expect(step(dirty, 'configure').status).toBe('failed')
    expect(step(dirty, 'configure').hint).toContain('重新签发')
    expect(step(dirty, 'issue').status).toBe('locked')
    expect(step(dirty, 'verify').status).toBe('locked')
    expect(step(dirty, 'gateway').status).toBe('locked')

    const failed = buildWorkflowSteps(
      input({ issued: true, issueFailed: true, current: 'configure' })
    )
    expect(step(failed, 'configure').status).toBe('failed')
    expect(step(failed, 'issue').status).toBe('locked')
  })
})

describe('AuthorizationWorkflow', () => {
  it('renders four nodes and disables locked steps', () => {
    const steps = buildWorkflowSteps(input({ issued: true, current: 'issue' }))
    const wrapper = mount(AuthorizationWorkflow, {
      props: { steps, current: 'issue' }
    })

    const nodes = wrapper.findAll('.workflow-node')
    expect(nodes).toHaveLength(4)
    expect(nodes[0].classes()).toContain('is-completed')
    expect(nodes[1].classes()).toContain('is-current')
    expect(nodes[2].attributes('disabled')).toBeDefined()
    expect(nodes[0].text()).toContain('配置权限')
  })

  it('emits navigation only for enabled completed nodes', async () => {
    const steps = buildWorkflowSteps(input({ issued: true, current: 'issue' }))
    const wrapper = mount(AuthorizationWorkflow, {
      props: { steps, current: 'issue' }
    })

    await wrapper.findAll('.workflow-node')[0].trigger('click')
    expect(wrapper.emitted('navigate')?.[0]).toEqual(['configure'])
  })
})
