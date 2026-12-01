/**
 * 真实后端连通性检查：走前端同一套 Axios 封装与 Bearer Token。
 * 用法：ASL_API_TOKEN=... npx vite-node scripts/check-api.ts
 */
import { apiBaseUrl, authToken } from '../src/api/session'
import { fetchHealth, fetchSystemInfo } from '../src/api/system'
import { ApiError } from '../src/api/http'

async function main(): Promise<void> {
  apiBaseUrl.value = process.env.ASL_BASE_URL || 'http://127.0.0.1:8000'
  authToken.value = process.env.ASL_API_TOKEN || ''

  const health = await fetchHealth()
  console.log(`health: ${health.status} v${health.version} uptime=${health.uptime_seconds}s`)

  const system = await fetchSystemInfo()
  console.log(`system: commit=${system.git_commit.slice(0, 7)} profile=${system.profile}`)
  console.log(`audit: entries=${system.audit.entries} status=${system.audit.status}`)
  console.log(`deepseek: configured=${system.deepseek.configured} ${system.deepseek.live_calls_used}/${system.deepseek.live_calls_limit}`)

  authToken.value = 'definitely-wrong-token'
  try {
    await fetchSystemInfo()
    throw new Error('wrong token was accepted')
  } catch (failure) {
    if (!(failure instanceof ApiError) || failure.code !== 'LOCAL_AUTH_INVALID') {
      throw failure
    }
    console.log(`auth guard: rejected with ${failure.code}`)
  }
}

main().catch((failure) => {
  console.error(failure)
  process.exit(1)
})
