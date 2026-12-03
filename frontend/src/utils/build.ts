/** Build-time metadata injected by Vite; falls back when the value is absent. */
export const APP_COMMIT: string = import.meta.env.VITE_APP_COMMIT || 'unknown'
export const APP_VERSION: string = import.meta.env.VITE_APP_VERSION || '0.0.0'
