import { ref } from 'vue'

/** Runtime-only session state. Never persisted to localStorage/sessionStorage. */
export const DEFAULT_API_BASE = 'http://127.0.0.1:8000'

export const apiBaseUrl = ref(DEFAULT_API_BASE)
export const authToken = ref('')

export function normalizeBase(value: string): string {
  return (value || DEFAULT_API_BASE).trim().replace(/\/+$/, '')
}
