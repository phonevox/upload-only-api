import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from './api'

/**
 * GET com cancelamento de respostas velhas.
 * reload()          -> volta ao esqueleto (atualização pedida pelo usuário)
 * reload({ silent }) -> revalida em segundo plano, sem esconder os dados
 */
export function useResource<T>(path: string | null) {
  const [data, setData] = useState<T | undefined>()
  const [error, setError] = useState<unknown>()
  const [loading, setLoading] = useState(path !== null)
  const ctrl = useRef<AbortController | null>(null)

  const load = useCallback(
    async (opts: { silent?: boolean } = {}) => {
      if (!path) return
      ctrl.current?.abort()
      const c = (ctrl.current = new AbortController())
      if (!opts.silent) {
        setLoading(true)
        setError(undefined)
      }
      try {
        const res = await api<T>(path, { signal: c.signal })
        if (c.signal.aborted) return
        setData(res)
        setError(undefined)
      } catch (err) {
        if (c.signal.aborted) return
        // falha silenciosa mantém os dados antigos na tela; só mostra erro se não há nada
        if (!opts.silent) setError(err)
      } finally {
        if (!c.signal.aborted) setLoading(false)
      }
    },
    [path],
  )

  useEffect(() => {
    void load()
    return () => ctrl.current?.abort()
  }, [load])

  return { data, error, loading, reload: load, setData }
}

/** Repete `fn` a cada `ms` enquanto a aba estiver visível. */
export function useInterval(fn: () => void, ms: number | null) {
  const saved = useRef(fn)
  saved.current = fn
  useEffect(() => {
    if (ms === null) return
    const id = setInterval(() => document.visibilityState === 'visible' && saved.current(), ms)
    return () => clearInterval(id)
  }, [ms])
}
