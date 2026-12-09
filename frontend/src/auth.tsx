import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { api, getToken, setToken, UNAUTHORIZED_EVENT, type User } from './api'

type Auth = {
  user: User | null
  checking: boolean
  login: (username: string, password: string) => Promise<void>
  logout: () => void
}
const AuthCtx = createContext<Auth>(null!)
export const useAuth = () => useContext(AuthCtx)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [checking, setChecking] = useState(!!getToken())

  const logout = useCallback(() => {
    setToken(null)
    setUser(null)
  }, [])

  // sessão salva: confirma o token com /users/me
  useEffect(() => {
    if (!getToken()) return
    api<User>('/v1/users/me')
      .then(setUser)
      .catch(() => setToken(null))
      .finally(() => setChecking(false))
  }, [])

  useEffect(() => {
    window.addEventListener(UNAUTHORIZED_EVENT, logout)
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, logout)
  }, [logout])

  const login = useCallback(async (username: string, password: string) => {
    const { token } = await api<{ token: string }>('/v1/users/login', { method: 'POST', json: { username, password } })
    setToken(token)
    try {
      setUser(await api<User>('/v1/users/me'))
    } catch (err) {
      setToken(null)
      throw err
    }
  }, [])

  return <AuthCtx.Provider value={{ user, checking, login, logout }}>{children}</AuthCtx.Provider>
}

export const isAdmin = (u: User | null) => u?.role === 'admin' || u?.role === 'superadmin'
