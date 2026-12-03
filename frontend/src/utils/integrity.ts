import type { AuditVerifyResult } from '@/api/types'

export type IntegrityTone = 'ok' | 'warn' | 'danger' | 'neutral'

export interface IntegrityView {
  label: string
  tone: IntegrityTone
  detail: string
  tail: boolean
}

/**
 * Turn the backend verification status into UI copy. Only an UNANCHORED result
 * whose reason is the documented tail-coverage gap may be called "待封存";
 * tampering and invalid checkpoints keep their own vocabulary.
 */
export function describeIntegrity(result: AuditVerifyResult | null): IntegrityView {
  if (!result) {
    return { label: '未验证', tone: 'neutral', detail: '点击刷新后由后端验证', tail: false }
  }
  const uncovered = Math.max(0, result.total - result.covered_end)
  if (result.status === 'VERIFIED') {
    return { label: '已验证', tone: 'ok', detail: `覆盖 ${result.covered_end} / ${result.total} 条`, tail: false }
  }
  if (result.status === 'UNANCHORED') {
    const tail = uncovered > 0 && /not covered|entries not covered/i.test(result.reason || '')
    return {
      label: tail ? '尾部待封存' : '覆盖不完整',
      tone: 'warn',
      detail: tail
        ? `已覆盖 ${result.covered_end} / ${result.total} 条，尚有 ${uncovered} 条待签名检查点覆盖`
        : `覆盖 ${result.covered_end} / ${result.total} 条`,
      tail
    }
  }
  if (result.status === 'TAMPERED') {
    return { label: '链已损坏', tone: 'danger', detail: '哈希链不一致，请立即检查', tail: false }
  }
  if (result.status === 'INVALID_CHECKPOINT') {
    return { label: '检查点异常', tone: 'danger', detail: '签名或 Merkle Root 校验失败', tail: false }
  }
  if (result.status === 'MISSING') {
    return { label: '日志缺失', tone: 'danger', detail: '后端无法读取审计日志', tail: false }
  }
  return {
    label: result.status || '未知',
    tone: 'warn',
    detail: result.reason || '后端返回未识别状态',
    tail: false
  }
}
