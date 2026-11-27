import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import axios from 'axios'
import { useQueryClient } from '@tanstack/react-query'
import { api, refreshSession, setAccessToken, setSessionExpiredHandler, type AuthResponse } from '@/lib/api'
import type { User } from '@/lib/types'
import { setAppCurrency } from '@/lib/format'

interface AuthContextValue {
  user: User | null
  /** `offline`: não deu para restaurar a sessão por falta de conexão (não por sessão inválida) */
  status: 'loading' | 'authenticated' | 'guest' | 'offline'
  retry: () => void
  login: (email: string, password: string) => Promise<void>
  register: (name: string, email: string, password: string) => Promise<void>
  logout: () => Promise<void>
  setUser: (user: User) => void
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [status, setStatus] = useState<AuthContextValue['status']>('loading')
  const qc = useQueryClient()

  // Atualizada durante o render para que os filhos já formatem com a moeda certa
  setAppCurrency(user?.currency ?? 'BRL')

  const applySession = useCallback((data: AuthResponse) => {
    setAccessToken(data.accessToken)
    setUser(data.user)
    setStatus('authenticated')
  }, [])

  const clearSession = useCallback(() => {
    setAccessToken(null)
    setUser(null)
    setStatus('guest')
    qc.clear()
  }, [qc])

  const restore = useCallback(() => {
    // Restaura a sessão a partir do cookie httpOnly de refresh
    refreshSession()
      .then(applySession)
      .catch((err) => setStatus(axios.isAxiosError(err) && !err.response ? 'offline' : 'guest'))
  }, [applySession])

  useEffect(() => {
    setSessionExpiredHandler(clearSession)
    restore()
  }, [clearSession, restore])

  // Sem conexão na abertura: tenta de novo assim que a rede voltar
  useEffect(() => {
    if (status !== 'offline') return
    window.addEventListener('online', restore)
    return () => window.removeEventListener('online', restore)
  }, [status, restore])

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      status,
      setUser,
      retry: restore,
      login: async (email, password) => {
        const { data } = await api.post<AuthResponse>('/auth/login', { email, password })
        applySession(data)
      },
      register: async (name, email, password) => {
        const { data } = await api.post<AuthResponse>('/auth/register', { name, email, password })
        applySession(data)
      },
      logout: async () => {
        await api.post('/auth/logout').catch(() => undefined)
        clearSession()
      },
    }),
    [user, status, applySession, clearSession, restore],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth deve ser usado dentro de AuthProvider')
  return ctx
}
