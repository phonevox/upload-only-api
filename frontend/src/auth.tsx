import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { api, getToken, setToken, UNAUTHORIZED_EVENT, type User } from './api'
import { useToast } from './ui/ui'

/** Por que a volta do Aegis não entrou (vem do servidor no fragmento: só valores conhecidos). */
export const AEGIS_ERRORS: Record<string, string> = {
  no_account: 'Sua conta do Aegis ainda não tem usuário no UOE. Peça para um administrador criar.',
  no_access: 'Sua conta do Aegis não tem acesso ao painel do UOE.',
  disabled: 'Esta conta está desativada.',
  unverified: 'Confirme seu e-mail no Aegis antes de entrar pela primeira vez.',
  email_in_use: 'Outra conta do UOE já usa este e-mail. Fale com um administrador.',
  state: 'A entrada pelo Aegis expirou. Tente de novo.',
  denied: 'A entrada pelo Aegis foi cancelada.',
  token: 'O Aegis recusou o UOE. Um administrador precisa conferir as credenciais do aplicativo.',
  issuer: 'A resposta veio de outro Aegis. Um administrador precisa conferir o AEGIS_ISSUER.',
}
const SESSION = /^uoe_ses_[A-Za-z0-9_-]{43}$/

/**
 * A volta do login pelo Aegis: /#aegis_session=... (guarda a sessão) ou /#aegis_error=... (o motivo).
 * Lê uma vez e limpa o endereço, para a sessão não ficar no histórico.
 */
function takeAegisReturn(): string | null {
  const h = new URLSearchParams(window.location.hash.slice(1))
  const session = h.get('aegis_session')
  const error = h.get('aegis_error')
  if (session === null && error === null) return null
  window.history.replaceState(null, '', window.location.pathname + window.location.search)
  if (session !== null && SESSION.test(session)) setToken(session)
  if (error === null) return null
  return AEGIS_ERRORS[error] ?? 'Não deu para entrar pelo Aegis. Tente de novo.'
}

type Auth = {
  user: User | null
  /** a volta do Aegis recusou a entrada: o motivo, para a tela de login */
  aegisError: string | null
  checking: boolean
  login: (username: string, password: string) => Promise<void>
  logout: () => void
}
const AuthCtx = createContext<Auth>(null!)
export const useAuth = () => useContext(AuthCtx)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  // antes do checking: a sessão que voltou do Aegis já conta como salva
  const [aegisError] = useState(takeAegisReturn)
  const [checking, setChecking] = useState(!!getToken())

  const toast = useToast()
  useEffect(() => {
    if (aegisError) toast(aegisError, 'danger')
  }, [aegisError, toast])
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

  return <AuthCtx.Provider value={{ user, aegisError, checking, login, logout }}>{children}</AuthCtx.Provider>
}


