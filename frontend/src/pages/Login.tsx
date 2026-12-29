import { useState, type FormEvent } from 'react'
import { useAuth } from '../auth'
import { ApiError, errorText, type LoginModes } from '../api'
import { useResource } from '../useResource'
import { IconAegis } from '../ui/icons'
import { Button, ErrorState, Field, Input, Skeleton } from '../ui/ui'

export function LoginPage() {
  const { login, aegisError } = useAuth()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(aegisError)
  // o servidor diz como se entra: AEGIS_ENABLED mostra o botão, AEGIS_ONLY tira o usuário e senha
  const modes = useResource<LoginModes>('/v1/panel/aegis')
  const aegis = modes.data?.enabled === true
  const only = modes.data?.only === true
  const [leaving, setLeaving] = useState(false)

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    setPending(true)
    setError(null)
    try {
      await login(String(form.get('username')), String(form.get('password')))
    } catch (err) {
      setError(err instanceof ApiError && err.status === 401 ? 'Usuário ou senha incorretos.' : errorText(err))
    } finally {
      setPending(false)
    }
  }

  return (
    <main className="flex min-h-dvh items-center justify-center p-4">
      <div className="flex w-full max-w-sm flex-col gap-6">
        {/* mesmo cabeçalho do painel (título, régua, subtítulo), centralizado */}
        <div className="text-center">
          <h1 className="border-b border-line pb-2 text-[34px] leading-none font-bold">uoe<span className="text-link">/</span>painel</h1>
          <p className="mt-2 text-xs text-muted">backups das centrais, guardados no drive e rotacionados</p>
        </div>
        {error && <p role="alert" className="text-center text-sm text-danger">{error}</p>}
        {modes.loading && <Skeleton rows={2} />}
        {!!modes.error && <ErrorState error={modes.error} onRetry={() => void modes.reload()} />}
        {modes.data && !only && <form onSubmit={submit} className="flex flex-col gap-4">
          <Field label="Usuário">
            {({ id }) => <Input id={id} name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} required autoFocus />}
          </Field>
          <Field label="Senha">
            {({ id }) => <Input id={id} name="password" type="password" autoComplete="current-password" required />}
          </Field>
          <Button type="submit" variant="primary" pending={pending}>[entrar]</Button>
        </form>}
        {/* com os dois, o principal é o usuário e senha; sozinho, o Aegis é o principal */}
        {aegis && (
          <>
            {!only && <p className="text-center text-xs text-muted">ou</p>}
            <Button variant={only ? 'primary' : 'secondary'} pending={leaving} onClick={() => (setLeaving(true), window.location.assign('/v1/panel/aegis/start'))}>
              <IconAegis />
              entrar com aegis
            </Button>
          </>
        )}
      </div>
    </main>
  )
}
