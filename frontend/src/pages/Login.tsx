import { useState, type FormEvent } from 'react'
import { useAuth } from '../auth'
import { ApiError, errorText } from '../api'
import { Button, Field, Input } from '../ui/ui'

export function LoginPage() {
  const { login } = useAuth()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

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
        <form onSubmit={submit} className="flex flex-col gap-4">
          <Field label="Usuário">
            {({ id }) => <Input id={id} name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} required autoFocus />}
          </Field>
          <Field label="Senha">
            {({ id }) => <Input id={id} name="password" type="password" autoComplete="current-password" required />}
          </Field>
          {error && <p role="alert" className="text-sm text-danger">{error}</p>}
          <Button type="submit" variant="primary" pending={pending}>[entrar]</Button>
        </form>
      </div>
    </main>
  )
}
