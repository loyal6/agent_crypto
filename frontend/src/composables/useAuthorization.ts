import { ref } from 'vue'
import { ApiError } from '@/api/http'
import {
  invokeGateway,
  issueToken as issueTokenApi,
  verifyToken as verifyTokenApi,
  type GatewayEnvelope,
  type GatewayInvokePayload,
  type IssuedToken,
  type TokenClaims,
  type TokenIssuePayload
} from '@/api/authorization'
import {
  claimsFromIssued,
  classifyGatewayEnvelope,
  verifyStateForCode,
  type GatewayOutcome,
  type VerifyState
} from '@/utils/authorization'

function safeError(error: unknown, secrets: string[]): { code: string; message: string } {
  const rawCode = error instanceof ApiError ? error.code : 'UNKNOWN'
  const rawMessage = error instanceof ApiError
    ? error.message
    : error instanceof Error
      ? error.message
      : '请求失败'
  let message = rawMessage || '请求失败'
  for (const secret of secrets) {
    if (secret) message = message.split(secret).join('[redacted]')
  }
  return { code: rawCode, message }
}

export function useAuthorization() {
  const issued = ref<IssuedToken | null>(null)
  const activeToken = ref('')
  const activeClaims = ref<TokenClaims | null>(null)
  const claimsSource = ref<'issued' | 'verified' | ''>('')

  const issuing = ref(false)
  const issueError = ref<{ code: string; message: string } | null>(null)

  const verifyInput = ref('')
  const verifying = ref(false)
  const verifyState = ref<VerifyState>('IDLE')
  const verifyMessage = ref('')

  const pendingInvoke = ref<GatewayInvokePayload | null>(null)
  const invoking = ref(false)
  const gatewayEnvelope = ref<GatewayEnvelope | null>(null)
  const gatewayOutcome = ref<GatewayOutcome>('IDLE')
  const gatewayError = ref<{ code: string; message: string } | null>(null)

  function resetGateway(): void {
    pendingInvoke.value = null
    gatewayEnvelope.value = null
    gatewayOutcome.value = 'IDLE'
    gatewayError.value = null
  }

  async function issue(payload: TokenIssuePayload): Promise<boolean> {
    issuing.value = true
    issueError.value = null
    try {
      const data = await issueTokenApi(payload)
      issued.value = data
      activeToken.value = data.token
      activeClaims.value = claimsFromIssued(data)
      claimsSource.value = 'issued'
      verifyInput.value = data.token
      verifyState.value = 'IDLE'
      verifyMessage.value = ''
      resetGateway()
      return true
    } catch (error) {
      issueError.value = safeError(error, [activeToken.value])
      return false
    } finally {
      issuing.value = false
    }
  }

  function loadIssuedToken(): void {
    if (!issued.value) return
    verifyInput.value = issued.value.token
  }

  async function verify(): Promise<boolean> {
    const token = verifyInput.value.trim()
    if (!token) {
      verifyState.value = 'ERROR'
      verifyMessage.value = '请先粘贴或载入 Token'
      return false
    }
    verifying.value = true
    verifyState.value = 'IDLE'
    verifyMessage.value = ''
    // The token under test becomes the active credential even if verification
    // fails, so a negative Gateway test never accidentally reuses an older token.
    activeToken.value = token
    activeClaims.value = null
    claimsSource.value = ''
    resetGateway()
    try {
      const claims = await verifyTokenApi(token)
      activeClaims.value = claims
      claimsSource.value = 'verified'
      verifyState.value = 'VERIFIED'
      verifyMessage.value = '后端签名与声明校验通过'
      return true
    } catch (error) {
      const failure = safeError(error, [token])
      verifyState.value = verifyStateForCode(failure.code)
      verifyMessage.value = `${failure.code} · ${failure.message}`
      return false
    } finally {
      verifying.value = false
    }
  }

  function prepareInvoke(payload: GatewayInvokePayload): boolean {
    if (!payload.token) return false
    pendingInvoke.value = { ...payload }
    return true
  }

  function cancelInvoke(): void {
    if (invoking.value) return
    pendingInvoke.value = null
  }

  async function confirmInvoke(): Promise<boolean> {
    const payload = pendingInvoke.value
    if (!payload || invoking.value) return false
    invoking.value = true
    gatewayEnvelope.value = null
    gatewayOutcome.value = 'IDLE'
    gatewayError.value = null
    try {
      const envelope = await invokeGateway(payload)
      gatewayEnvelope.value = envelope
      gatewayOutcome.value = classifyGatewayEnvelope(envelope)
      pendingInvoke.value = null
      return envelope.ok === true
    } catch (error) {
      gatewayError.value = safeError(error, [payload.token, activeToken.value])
      gatewayOutcome.value = 'ERROR'
      pendingInvoke.value = null
      return false
    } finally {
      invoking.value = false
    }
  }

  function clearToken(): void {
    issued.value = null
    activeToken.value = ''
    activeClaims.value = null
    claimsSource.value = ''
    issueError.value = null
    verifyInput.value = ''
    verifyState.value = 'IDLE'
    verifyMessage.value = ''
    resetGateway()
  }

  return {
    issued,
    activeToken,
    activeClaims,
    claimsSource,
    issuing,
    issueError,
    verifyInput,
    verifying,
    verifyState,
    verifyMessage,
    pendingInvoke,
    invoking,
    gatewayEnvelope,
    gatewayOutcome,
    gatewayError,
    issue,
    loadIssuedToken,
    verify,
    resetGateway,
    prepareInvoke,
    cancelInvoke,
    confirmInvoke,
    clearToken
  }
}
