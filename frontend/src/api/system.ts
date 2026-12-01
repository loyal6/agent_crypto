import { get } from './http'
import type { HealthInfo, SystemInfo } from './types'

export function fetchHealth(): Promise<HealthInfo> {
  return get<HealthInfo>('/api/health')
}

export function fetchSystemInfo(): Promise<SystemInfo> {
  return get<SystemInfo>('/api/system/info')
}
