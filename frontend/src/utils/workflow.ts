import type { GatewayOutcome, VerifyState } from '@/utils/authorization'

export type WorkflowStep = 'configure' | 'issue' | 'verify' | 'gateway'
export type StepStatus = 'locked' | 'active' | 'completed' | 'failed'

export interface WorkflowStepInput {
  current: WorkflowStep
  issued: boolean
  configDirty: boolean
  issueFailed: boolean
  issueAcknowledged: boolean
  verifyState: VerifyState
  gatewayAccess: boolean
  gatewayOutcome: GatewayOutcome
}

export interface WorkflowStepView {
  key: WorkflowStep
  index: string
  label: string
  description: string
  hint: string
  status: StepStatus
  navigable: boolean
}

function verifyFailed(state: VerifyState): boolean {
  return state === 'INVALID' || state === 'EXPIRED' || state === 'ERROR'
}

function gatewayFailed(outcome: GatewayOutcome): boolean {
  return outcome === 'DENIED' || outcome === 'FAILED' || outcome === 'UNKNOWN' || outcome === 'ERROR'
}

export function buildWorkflowSteps(input: WorkflowStepInput): WorkflowStepView[] {
  const pipelineReady = input.issued && !input.configDirty && !input.issueFailed
  const verifyReady = pipelineReady && input.issueAcknowledged
  const gatewayReady = verifyReady && input.gatewayAccess

  let configureStatus: StepStatus
  let configureHint: string
  if (input.configDirty) {
    configureStatus = 'failed'
    configureHint = '配置已修改，需重新签发'
  } else if (input.issueFailed) {
    configureStatus = 'failed'
    configureHint = '签发失败，请检查参数'
  } else if (input.issued) {
    configureStatus = 'completed'
    configureHint = '参数已签发'
  } else {
    configureStatus = input.current === 'configure' ? 'active' : 'locked'
    configureHint = input.current === 'configure' ? '待配置' : '尚未配置'
  }

  let issueStatus: StepStatus
  let issueHint: string
  if (!pipelineReady) {
    issueStatus = 'locked'
    issueHint = input.configDirty || input.issueFailed ? '当前凭证不可继续' : '等待签发'
  } else if (input.issueAcknowledged) {
    issueStatus = 'completed'
    issueHint = 'Token 已签发'
  } else {
    issueStatus = 'active'
    issueHint = 'Token 已签发，待继续'
  }

  let verifyStatus: StepStatus
  let verifyHint: string
  if (!verifyReady) {
    verifyStatus = 'locked'
    verifyHint = '等待签发确认'
  } else if (input.verifyState === 'VERIFIED') {
    verifyStatus = 'completed'
    verifyHint = 'VERIFIED'
  } else if (verifyFailed(input.verifyState)) {
    verifyStatus = 'failed'
    verifyHint = '验证未通过'
  } else {
    verifyStatus = 'active'
    verifyHint = '等待验证'
  }

  let gatewayStatus: StepStatus
  let gatewayHint: string
  if (!gatewayReady) {
    gatewayStatus = 'locked'
    gatewayHint = input.verifyState === 'VERIFIED' ? '等待进入调用' : '等待验签或负向入口'
  } else if (input.gatewayOutcome === 'EXECUTED') {
    gatewayStatus = 'completed'
    gatewayHint = 'Gateway 已执行'
  } else if (gatewayFailed(input.gatewayOutcome)) {
    gatewayStatus = 'failed'
    gatewayHint =
      input.gatewayOutcome === 'DENIED'
        ? '授权拒绝'
        : input.gatewayOutcome === 'FAILED'
          ? '工具执行失败'
          : input.gatewayOutcome === 'UNKNOWN'
            ? '执行结果未知'
            : '请求异常'
  } else if (input.gatewayOutcome === 'IDLE') {
    gatewayStatus = 'active'
    gatewayHint = '等待工具调用'
  } else {
    gatewayStatus = 'active'
    gatewayHint = '等待工具调用'
  }

  return [
    {
      key: 'configure',
      index: '01',
      label: '配置权限',
      description: '确定 Agent 能使用哪些工具和操作。',
      hint: configureHint,
      status: configureStatus,
      navigable: true
    },
    {
      key: 'issue',
      index: '02',
      label: '签发凭证',
      description: '生成带有权限约束的数字令牌。',
      hint: issueHint,
      status: issueStatus,
      navigable: pipelineReady
    },
    {
      key: 'verify',
      index: '03',
      label: '密码学验证',
      description: '确认 Token 的签名和有效期。',
      hint: verifyHint,
      status: verifyStatus,
      navigable: verifyReady
    },
    {
      key: 'gateway',
      index: '04',
      label: 'Gateway 调用',
      description: '检查具体调用并观察工具执行。',
      hint: gatewayHint,
      status: gatewayStatus,
      navigable: gatewayReady
    }
  ]
}

export function canEnterStep(
  steps: WorkflowStepView[],
  step: WorkflowStep
): boolean {
  const target = steps.find((item) => item.key === step)
  return Boolean(target?.navigable)
}
