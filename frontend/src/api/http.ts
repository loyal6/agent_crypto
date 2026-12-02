import axios, { AxiosError, type AxiosRequestConfig } from 'axios'
import type { ApiErrorBody, Envelope } from './types'
import { apiBaseUrl, authToken, normalizeBase } from './session'

export class ApiError extends Error {
  readonly code: string
  readonly requestId: string
  readonly status: number
  readonly data: unknown

  constructor(code: string, message: string, requestId = '', status = 0, data: unknown = null) {
    super(message)
    this.name = 'ApiError'
    this.code = code
    this.requestId = requestId
    this.status = status
    this.data = data
  }
}

let unauthorizedHandler: (() => void) | null = null
export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler
}

const isPinggyDemo =
  typeof window !== 'undefined' && /(^|\.)pinggy(-free)?\.(link|net)$/.test(window.location.hostname)

const client = axios.create({
  timeout: 60000,
  headers: isPinggyDemo ? { 'X-Pinggy-No-Screen': '1' } : {}
})

function isEnvelope(value: unknown): value is Envelope<unknown> {
  return !!value && typeof value === 'object' && 'ok' in value && 'request_id' in value
}

function bodyError(body: ApiErrorBody, status: number, data: unknown = null): ApiError {
  return new ApiError(body.code, body.message, body.request_id, status, data)
}

interface EnvelopeResponse<T> {
  body: Envelope<T>
  status: number
}

async function requestEnvelope<T>(config: AxiosRequestConfig): Promise<EnvelopeResponse<T>> {
  try {
    const response = await client.request<Envelope<T>>({
      ...config,
      baseURL: normalizeBase(apiBaseUrl.value),
      headers: {
        ...(config.headers || {}),
        ...(authToken.value ? { Authorization: `Bearer ${authToken.value}` } : {})
      }
    })
    const body = response.data
    if (!isEnvelope(body)) {
      throw new ApiError('INVALID_RESPONSE', '响应不是统一的 envelope 结构', '', response.status)
    }
    return { body, status: response.status }
  } catch (error) {
    if (error instanceof ApiError) throw error
    const axiosError = error as AxiosError<Envelope<unknown>>
    if (axiosError.code === 'ECONNABORTED') {
      throw new ApiError('TIMEOUT', '请求超时，后端可能未启动或任务耗时过长')
    }
    const response = axiosError.response
    if (response && isEnvelope(response.data) && response.data.error) {
      const failure = bodyError(response.data.error, response.status, response.data.data)
      if (failure.code === 'LOCAL_AUTH_REQUIRED' || failure.code === 'LOCAL_AUTH_INVALID') {
        unauthorizedHandler?.()
      }
      throw failure
    }
    throw new ApiError('NETWORK_ERROR', '无法连接后端，请确认已运行 python run_api.py')
  }
}

async function request<T>(config: AxiosRequestConfig): Promise<T> {
  const { body, status } = await requestEnvelope<T>(config)
  if (body.ok !== true) {
    const failure = body.error
      ? new ApiError(body.error.code, body.error.message, body.error.request_id, status, body.data)
      : new ApiError('INTERNAL_ERROR', '请求失败', body.request_id, status, body.data)
    if (failure.code === 'LOCAL_AUTH_REQUIRED' || failure.code === 'LOCAL_AUTH_INVALID') {
      unauthorizedHandler?.()
    }
    throw failure
  }
  return body.data as T
}

export function get<T>(url: string, params?: Record<string, unknown>): Promise<T> {
  return request<T>({ method: 'GET', url, params })
}

export function post<T>(url: string, data?: unknown, timeout = 60000): Promise<T> {
  return request<T>({ method: 'POST', url, data, timeout })
}

/** Keep HTTP 200 + ok=false envelope bodies for Gateway decisions; transport errors still throw. */
export async function postEnvelope<T>(
  url: string,
  data?: unknown,
  timeout = 60000
): Promise<Envelope<T>> {
  const { body } = await requestEnvelope<T>({ method: 'POST', url, data, timeout })
  return body
}

/** ZIP/二进制下载：错误分支仍是 JSON envelope，需要单独解析。 */
export async function downloadBlob(url: string, timeout = 120000): Promise<{ blob: Blob; filename: string }> {
  try {
    const response = await client.request<Blob>({
      method: 'GET',
      url,
      baseURL: normalizeBase(apiBaseUrl.value),
      responseType: 'blob',
      timeout,
      headers: authToken.value ? { Authorization: `Bearer ${authToken.value}` } : {}
    })
    const contentType = String(response.headers['content-type'] || '')
    if (contentType.includes('application/json')) {
      const text = await (response.data as Blob).text()
      const body = JSON.parse(text) as Envelope<unknown>
      throw new ApiError(
        body.error?.code || 'EXPORT_FORBIDDEN',
        body.error?.message || '导出失败',
        body.error?.request_id || body.request_id,
        response.status
      )
    }
    const disposition = String(response.headers['content-disposition'] || '')
    const match = /filename="?([^";]+)"?/.exec(disposition)
    return { blob: response.data, filename: match ? match[1] : 'export.zip' }
  } catch (error) {
    if (error instanceof ApiError) throw error
    const axiosError = error as AxiosError
    if (axiosError.code === 'ECONNABORTED') {
      throw new ApiError('TIMEOUT', '导出超时')
    }
    throw new ApiError('NETWORK_ERROR', '导出请求失败')
  }
}

export function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  URL.revokeObjectURL(url)
}
