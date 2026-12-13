import { computed, ref } from 'vue'

export type ThemeMode = 'light' | 'dark'

const STORAGE_KEY = 'asl-theme'
const PRINT_EVENT = 'asl:print-mode'
const mode = ref<ThemeMode>('light')
let initialized = false
let prePrintMode: ThemeMode | null = null

function applyTheme(next: ThemeMode): void {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  root.classList.toggle('dark', next === 'dark')
  root.dataset.theme = next
  root.style.setProperty('color-scheme', next)
}

function preparePrint(): void {
  if (typeof window === 'undefined') return
  if (prePrintMode || mode.value === 'light') {
    window.dispatchEvent(new Event(PRINT_EVENT))
    return
  }
  prePrintMode = mode.value
  mode.value = 'light'
  applyTheme('light')
  window.dispatchEvent(new Event(PRINT_EVENT))
}

function restoreAfterPrint(): void {
  if (!prePrintMode) return
  mode.value = prePrintMode
  applyTheme(prePrintMode)
  prePrintMode = null
}

export function initTheme(): void {
  if (initialized || typeof window === 'undefined') return
  initialized = true
  const saved = window.localStorage.getItem(STORAGE_KEY)
  mode.value = saved === 'dark' ? 'dark' : 'light'
  applyTheme(mode.value)
  window.addEventListener('beforeprint', preparePrint)
  window.addEventListener('afterprint', restoreAfterPrint)
}

export function useTheme() {
  initTheme()

  function setTheme(next: ThemeMode): void {
    mode.value = next
    applyTheme(next)
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(STORAGE_KEY, next)
    }
  }

  function toggleTheme(): void {
    setTheme(mode.value === 'dark' ? 'light' : 'dark')
  }

  function printWithLightTheme(): void {
    preparePrint()
    window.setTimeout(() => window.print(), 120)
  }

  return {
    mode,
    isDark: computed(() => mode.value === 'dark'),
    setTheme,
    toggleTheme,
    printWithLightTheme
  }
}
