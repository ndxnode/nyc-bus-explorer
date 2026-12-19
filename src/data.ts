import { useEffect, useState } from 'react'

const cache = new Map<string, unknown>()
const pending = new Map<string, Promise<unknown>>()

export async function read<T>(name: string): Promise<T> {
  if (cache.has(name)) return cache.get(name) as T
  if (!pending.has(name)) {
    const promise = fetch('./data/' + name + '.json')
      .then(async (r) => {
        if (!r.ok) throw Error('Data request failed (' + r.status + ')')
        const data: unknown = await r.json()
        // Cap retained history on long mobile sessions.
        if (cache.size >= 80) cache.delete(cache.keys().next().value!)
        cache.set(name, data)
        return data
      })
      .finally(() => pending.delete(name))
    pending.set(name, promise)
  }
  return pending.get(name) as Promise<T>
}

export function useData<T>(name: string | null) {
  const [state, set] = useState<{ name: string; error?: boolean; data?: T }>()
  const [retryCount, setRetry] = useState(0)
  useEffect(() => {
    if (!name) return
    let ignore = false
    read<T>(name).then(
      (data) => {
        if (!ignore) set({ name, data })
      },
      () => {
        if (!ignore) set({ name, error: true })
      },
    )
    return () => {
      ignore = true
    }
  }, [name, retryCount])
  const current = state && state.name === name ? state : undefined
  const data = current?.data ?? (name ? (cache.get(name) as T | undefined) : undefined)
  return {
    data,
    error: !!current?.error,
    retry: () => {
      set(undefined)
      setRetry((c) => c + 1)
    },
  }
}
