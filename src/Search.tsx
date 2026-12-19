import { useEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import {
  ArrowRight,
  Bookmark,
  ChevronRight,
  MapPin,
  Search as SearchIcon,
  SearchCheck,
  X,
} from 'lucide-react'
import { useApp } from './context'
import type { SearchMode } from './context'
import { Dialog, IconButton, RouteChip, Select } from './controls'
import { useData } from './data'
import { boroughs, kinds, kindLabel, routeKey, stopLabel } from './model'
import type { Route, StationIndex, RankingData } from './model'
import { matches, openRoute } from './state'
import { question, answer } from './questions'

type Hit = { r: Route; sid?: number; name?: string }
const choices = (all: string, list: string[]) =>
  [['', all], ...list.map((s) => [s, s])] as [string, string][]
export function Search({ mode, close }: { mode: SearchMode; close: () => void }) {
  const { index, bookmarks, page, change } = useApp()
  const [text, setText] = useState(''),
    [area, setArea] = useState(''),
    [kind, setKind] = useState(''),
    [saved, setSaved] = useState(false)
  const [current, point] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const compare = mode.kind === 'compare'
  const term = text.trim()
  const stationData = useData<StationIndex>(term.length >= 2 && !compare ? 'stations' : null)
  const parsed = useMemo(
    () => (!compare && !area && !kind && !saved ? question(term, index, page) : null),
    [term, compare, area, kind, saved, index, page],
  )
  const stats = useData<RankingData>(parsed && parsed.intent !== 'navigate' ? 'rank' : null)
  const reply = useMemo(
    () => (parsed && stats.data ? answer(parsed, index, page, stats.data) : ''),
    [parsed, index, page, stats.data],
  )
  const available = useMemo(
    () =>
      index.routes.filter(
        (r) =>
          (!area || r.borough === area) &&
          (!kind || r.kind === kind) &&
          (!saved || bookmarks.includes(r.id)) &&
          (!compare ||
            !page.compare.includes(r.id) ||
            (mode.slot !== undefined && page.compare[mode.slot] === r.id)),
      ),
    [index, kind, area, bookmarks, saved, compare, page.compare, mode.slot],
  )
  const hits = useMemo(() => {
    const key = routeKey(term)
    const score = (r: Route) => (routeKey(r.id) === key ? 0 : routeKey(r.id).startsWith(key) ? 1 : 2)
    const results: Hit[] = available
      .filter((r) => matches(r, term))
      .sort((a, b) => score(a) - score(b))
      .map((r) => ({ r }))
    if (stationData.data && term.length >= 2) {
      const seen = new Map(available.map((r) => [r.id, r]))
      const normalize = (s: string) =>
        s
          .toLowerCase()
          .replace(/\bstreet\b/g, 'st')
          .replace(/\bavenue\b/g, 'av')
          .replace(/\W/g, '')
      const sought = normalize(term)
      if (sought.length >= 2) {
        let added = 0
        for (const [sid, [name, ids]] of Object.entries(stationData.data)) {
          if (sid !== term && !normalize(name).includes(sought)) continue
          for (const id of ids) {
            const r = seen.get(id)
            if (r) {
              results.push({ r, sid: +sid, name })
              added++
            }
          }
          if (added >= 50) break
        }
      }
    }
    return results
  }, [term, available, stationData.data])
  const quick = term === '' && !saved && !area && !kind && !compare
  const offset = parsed ? 1 : 0
  const total = hits.length + offset
  const [limit, reveal] = useState(45)
  useEffect(() => {
    point(0)
    reveal(45)
    document.querySelector('.search-list')?.scrollTo(0, 0)
  }, [term, area, kind, saved])
  const sel = (n: number) => {
    if (!n && parsed) {
      change(parsed.target)
      close()
      return
    }
    const hit = hits[n - offset]
    if (!hit) return
    if (compare) {
      const ids = [...page.compare]
      ids[mode.slot ?? ids.length] = hit.r.id
      change({ compare: ids })
    } else change({ ...openRoute(hit.r.id), stop: hit.sid ?? 0, tab: hit.sid ? 'stops' : 'overview' })
    close()
  }
  function key(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter' && total > 0) {
      e.preventDefault()
      sel(current)
      return
    }
    if (!['ArrowUp', 'ArrowDown'].includes(e.key) || !total) return
    e.preventDefault()
    const next = (current + (e.key === 'ArrowUp' ? -1 : 1) + total) % total
    point(next)
    reveal((n) => Math.max(n, next + 10))
    requestAnimationFrame(() =>
      document.getElementById('hit-' + next)?.scrollIntoView({ block: 'nearest' }),
    )
  }
  const suggestions = ['Busiest routes in Queens at 8 AM', 'S78 weekends in October', 'M15 vs M15-SBS']
  return (
    <Dialog className="search-dialog" close={close} label={compare ? 'Choose a route' : 'Find a bus'}>
      <div className="search-bar">
        <SearchIcon size={19} />
        <input
          ref={input}
          data-autofocus
          role="combobox"
          aria-expanded="true"
          aria-controls="search-hits"
          aria-activedescendant={total ? 'hit-' + current : undefined}
          autoComplete="off"
          aria-label="Search routes"
          onKeyDown={key}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={compare ? 'Route or neighborhood' : 'Route, stop, neighborhood or question'}
        />
        {text && (
          <IconButton
            label="Clear search"
            onClick={() => {
              setText('')
              input.current?.focus()
            }}
          >
            <X size={16} />
          </IconButton>
        )}
      </div>
      <div className="search-filters">
        <Select
          label="Filter by borough"
          value={area}
          options={choices('All boroughs', boroughs)}
          onChange={setArea}
        />
        <Select
          label="Filter by service"
          value={kind}
          options={choices('All services', kinds)}
          onChange={setKind}
        />
        <button
          className="btn"
          aria-pressed={saved}
          onClick={() => setSaved(!saved)}
          aria-label="Saved routes"
        >
          <Bookmark size={15} fill={saved ? 'currentColor' : 'none'} />
          <span>Saved</span>
        </button>
      </div>
      {quick && (
        <div className="suggestions">
          {suggestions.map((s) => (
            <button
              key={s}
              onClick={() => {
                setText(s)
                input.current?.focus()
              }}
            >
              {s}
              <ArrowRight size={14} />
            </button>
          ))}
        </div>
      )}
      <div className="search-list">
        <p className="mini-label">
          {term ? 'Search results' : saved ? 'Saved routes' : available.length + ' routes'}
        </p>
        <div id="search-hits" role="listbox" aria-label="Matching routes">
          {parsed && (
            <button
              className="search-hit question"
              id="hit-0"
              role="option"
              aria-selected={current === 0}
              onClick={() => sel(0)}
            >
              <SearchCheck size={21} />
              <span>
                <b>{parsed.title}</b>
                {reply && (
                  <strong className="quick-answer" aria-live="polite">
                    {reply}
                  </strong>
                )}
                <small>{parsed.scope}</small>
              </span>
              <ArrowRight size={17} />
            </button>
          )}
          {hits.slice(0, limit).map(({ r, sid, name }, i) => (
            <button
              className="search-hit"
              key={r.id + '-' + sid}
              id={'hit-' + (i + offset)}
              role="option"
              aria-selected={current === i + offset}
              onClick={() => sel(i + offset)}
            >
              <RouteChip label={r.label} small />
              <span>
                <b>
                  {name ? (
                    <>
                      <MapPin size={13} /> {stopLabel(name)}
                    </>
                  ) : (
                    r.title
                  )}
                </b>
                <small>
                  {name ? 'Stop ' + sid + ' · ' + r.title : r.borough + ' · ' + kindLabel(r.kind)}
                </small>
              </span>
              {bookmarks.includes(r.id) && <Bookmark size={14} fill="currentColor" />}
              <ChevronRight size={16} />
            </button>
          ))}
        </div>
        {limit < hits.length && (
          <button className="btn wide" onClick={() => reveal((n) => n + 60)}>
            Show more results
          </button>
        )}
        {!total && (
          <div className="empty">
            {saved && !bookmarks.length
              ? 'Bookmark a route to find it here.'
              : stationData.error
                ? 'Stop search is unavailable. Try a route number.'
                : 'No match. Try a route number, a street or a different filter.'}
            <button
              className="link-btn"
              onClick={() => {
                setSaved(false)
                setKind('')
                setArea('')
                setText('')
                input.current?.focus()
              }}
            >
              See all routes
            </button>
          </div>
        )}
      </div>
    </Dialog>
  )
}
