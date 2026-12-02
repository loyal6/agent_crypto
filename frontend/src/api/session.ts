import { ref } from 'vue'

/** Runtime-only session state. Never persisted to localStorage/sessionStorage. */
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '::1'])
const browserHost = typeof window === 'undefined' ? '' : window.location.hostname
const browserProtocol = typeof window === 'undefined' ? '' : window.location.protocol
export const DEFAULT_API_BASE =
  !browserHost || LOOPBACK_HOSTS.has(browserHost) || !/^https?:$/.test(browserProtocol)
    ? 'http://127.0.0.1:8000'
    : window.location.origin

export const apiBaseUrl = ref(DEFAULT_API_BASE)
export const authToken = ref('')

export function normalizeBase(value: string): string {
  return (value || DEFAULT_API_BASE).trim().replace(/\/+$/, '')
}
