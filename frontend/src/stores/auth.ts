import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { ApiError } from '@/api/http'
import { fetchHealth, fetchSystemInfo } from '@/api/system'
import { apiBaseUrl, authToken, normalizeBase } from '@/api/session'
import type { HealthInfo, SystemInfo } from '@/api/types'

export const useAuthStore = defineStore('auth', () => {
  const baseUrl = ref(apiBaseUrl.value)
  const token = ref(authToken.value)
  const health = ref<HealthInfo | null>(null)
  const system = ref<SystemInfo | null>(null)
  const error = ref('')
  const loading = ref(false)

  const connected = computed(() => !!token.value && !!system.value)

  async function connect(inputBase: string, inputToken: string): Promise<void> {
    error.value = ''
    loading.value = true
    apiBaseUrl.value = normalizeBase(inputBase)
    authToken.value = inputToken.trim()
    baseUrl.value = apiBaseUrl.value
    token.value = authToken.value
    try {
      health.value = await fetchHealth()
      system.value = await fetchSystemInfo()
    } catch (failure) {
      authToken.value = ''
      token.value = ''
      system.value = null
      health.value = null
      error.value = failure instanceof ApiError ? failure.message : '连接失败'
      throw failure
    } finally {
      loading.value = false
    }
  }

  function logout(): void {
    apiBaseUrl.value = baseUrl.value
    authToken.value = ''
    token.value = ''
    system.value = null
    health.value = null
    error.value = ''
  }

  return { baseUrl, token, health, system, error, loading, connected, connect, logout }
})
