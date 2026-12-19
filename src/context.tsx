import { createContext, useContext } from 'react'
import type { Change, Index, Page, Route } from './model'

export type SearchMode = { kind: 'explore' | 'compare'; slot?: number }
export type AppValue = {
  index: Index
  page: Page
  route: Route
  change: Change
  search: (mode?: SearchMode) => void
  guide: () => void
  period: () => void
  bookmarks: string[]
  toggle: (id: string) => void
  notify: (message: string) => void
}
export const AppContext = createContext<AppValue | null>(null)
export function useApp() {
  const ctx = useContext(AppContext)
  if (!ctx) throw Error('Explorer context is missing')
  return ctx
}
