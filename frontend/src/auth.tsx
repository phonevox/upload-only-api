import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { api, getToken, setToken, UNAUTHORIZED_EVENT, type User } from './api'
import { useToast } from './ui/ui'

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

  const toast = useToast()
  const clear = useCallback(() => {
    setToken(null)
    setUser(null)
  }, [])
  // sair de propósito: apaga a sessão no servidor também (se falhar, ela expira sozinha)
  const logout = useCallback(() => {
    void api('/v1/panel/logout', { method: 'POST' }).catch(() => {})
    clear()
  }, [clear])

  // sessão salva: confirma o token com /users/me
  useEffect(() => {
    if (!getToken()) return
    api<User>('/v1/users/me')
      .then(setUser)
      .catch(() => setToken(null))
      .finally(() => setChecking(false))
  }, [])

  // 401 em qualquer chamada: volta para o login e avisa uma vez (a primeira limpa o token; as outras não avisam de novo)
  useEffect(() => {
    const onUnauthorized = (e: Event) => {
      if (getToken()) {
        toast((e as CustomEvent<{ expired?: boolean }>).detail?.expired ? 'Você foi desconectado por inatividade.' : 'Você foi desconectado.', 'warning')
      }
      clear()
    }
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized)
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized)
  }, [clear, toast])

  const login = useCallback(async (username: string, password: string) => {
    const { token } = await api<{ token: string }>('/v1/panel/login', { method: 'POST', json: { username, password } })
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


