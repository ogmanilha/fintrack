import axios, { AxiosError, type InternalAxiosRequestConfig } from 'axios'
import type { ApiErrorBody, User } from './types'

export const api = axios.create({ baseURL: '/api', withCredentials: true })

let accessToken: string | null = null
let onSessionExpired: (() => void) | null = null

export function setAccessToken(token: string | null) {
  accessToken = token
}

export function setSessionExpiredHandler(fn: () => void) {
  onSessionExpired = fn
}

api.interceptors.request.use((config) => {
  if (accessToken) config.headers.Authorization = `Bearer ${accessToken}`
  return config
})

export interface AuthResponse {
  user: User
  accessToken: string
}

// Garante uma única chamada de refresh mesmo com várias requisições falhando ao mesmo tempo
let refreshing: Promise<AuthResponse> | null = null

export function refreshSession() {
  refreshing ??= axios
    .post<AuthResponse>('/api/auth/refresh', null, { withCredentials: true })
    .then((res) => {
      setAccessToken(res.data.accessToken)
      return res.data
    })
    .finally(() => {
      refreshing = null
    })
  return refreshing
}

api.interceptors.response.use(
  (res) => res,
  async (error: AxiosError) => {
    const original = error.config as (InternalAxiosRequestConfig & { _retry?: boolean }) | undefined
    const isAuthRoute = original?.url?.startsWith('/auth/') && !original.url.startsWith('/auth/password')

    if (error.response?.status === 401 && original && !original._retry && !isAuthRoute) {
      original._retry = true
      try {
        await refreshSession()
        return api(original)
      } catch {
        setAccessToken(null)
        onSessionExpired?.()
      }
    }
    return Promise.reject(error)
  },
)

export function getErrorMessage(error: unknown, fallback = 'Algo deu errado. Tente novamente.') {
  if (axios.isAxiosError<ApiErrorBody>(error)) {
    const body = error.response?.data
    if (body?.error?.details?.length) return body.error.details[0].message
    if (body?.error?.message) return body.error.message
    if (!error.response) return 'Não foi possível conectar ao servidor'
  }
  return fallback
}
