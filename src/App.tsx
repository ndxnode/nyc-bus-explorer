import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Bookmark,
  BookOpen,
  ChartNoAxesColumn,
  ChevronRight,
  GitCompareArrows,
  Map as MapIcon,
  Search as SearchIcon,
} from 'lucide-react'
import { AppContext, useApp } from './context'
import type { SearchMode } from './context'
import { useData } from './data'
import type { Counts, Geography, HistoryData, Index, Page, Tab, View } from './model'
import { kindLabel, repo } from './model'
import { IconButton, Loading, PeriodButton, PeriodDialog, RouteChip, Share } from './controls'
import { openRoute, parsePage, urlFor } from './state'
import { Compare, Rankings } from './Rankings'
import { Guide } from './Guide'
import { Search } from './Search'
import { Overview, Service } from './Overview'
import { getSelection, Schedule, Stops } from './Stops'
import { matchSegments } from './segments'
import type { SegmentData } from './segments'
import { PerformanceModes, SpeedPanel } from './SpeedPanel'
import MapView from './MapView'

function Header() {
  const { page, change, index, route, guide } = useApp()
  const options: [View, string, typeof MapIcon][] = [
    ['explore', 'Explore', MapIcon],
    ['rankings', 'Rankings', ChartNoAxesColumn],
    ['compare', 'Compare', GitCompareArrows],
  ]
  const navigate = (view: View) => {
    if (view === page.view) return
    if (view === 'explore') change({ ...openRoute(route.id), view })
    else if (view === 'compare')
      change({
        view,
        band: 'all',
        chart: 'hour',
        compare: page.compare.includes(route.id)
          ? page.compare
          : [route.id, ...page.compare.slice(0, 1)],
      })
    else change({ view, day: 'all', hour: -1, metric: 'daily', band: 'all', filter: '' })
  }
  return (
    <header className="main-header">
      <button
        className="brand"
        onClick={() => change(parsePage(index, ''))}
        aria-label="NYC Bus Explorer home"
      >
        <img src="./bus.svg" width="38" height="38" alt="" />
        <span>NYC Bus Explorer</span>
      </button>
      <nav aria-label="Main navigation">
        {options.map(([view, label, Icon]) => (
          <button
            key={view}
            aria-current={page.view === view ? 'page' : undefined}
            onClick={() => navigate(view)}
          >
            <Icon size={18} />
            {label}
          </button>
        ))}
      </nav>
      <div className="header-right">
        {page.view === 'explore' && (
          <div className="desktop-date">
            <PeriodButton />
          </div>
        )}
        <button className="guide-btn" title="Data guide" aria-label="Data guide" onClick={guide}>
          <BookOpen size={18} />
          <span>Data guide</span>
        </button>
        <Share />
      </div>
    </header>
  )
}

function Explorer() {
  const { page, change, route, search, bookmarks, toggle, guide } = useApp()
  const { tab } = page
  const geo = useData<Geography>('routes/' + route.id)
  const history = useData<HistoryData>('history/' + route.id)
  const counts = useData<Counts>('counts/' + route.id)
  const panel = useRef<HTMLDivElement>(null)
  const selection = useMemo(() => (geo.data ? getSelection(geo.data, page) : null), [geo.data, page])
  const speeds = useData<SegmentData>(page.layer === 'speeds' ? 'segments/' + route.id : null)
  const segments = useMemo(
    () =>
      selection && speeds.data ? matchSegments(speeds.data, selection.geo, selection.pattern, page) : [],
    [speeds.data, selection, page],
  )
  const saved = bookmarks.includes(route.id)
  const labels: [Tab, string][] = [
    ['overview', 'Overview'],
    ['stops', 'Stops'],
    ['schedule', 'Schedule'],
    ['service', 'Performance'],
  ]
  useEffect(() => {
    panel.current?.scrollTo({ top: 0 })
    if (window.innerWidth <= 830 && document.querySelector('.analysis')!.getBoundingClientRect().top < 0)
      document.querySelector('.analysis')?.scrollIntoView({ block: 'start' })
  }, [route.id, tab])
  return (
    <main className="explorer">
      <div className="info" ref={panel}>
        <div className="intro">
          <div className="search-row">
            <button
              className="search-open"
              aria-label="Search routes, stops or neighborhoods"
              onClick={() => search()}
            >
              <SearchIcon size={20} />
              <span>Search routes, stops or neighborhoods</span>
              <kbd aria-hidden="true">/</kbd>
            </button>
          </div>
          <div className="route-meta">
            <RouteChip label={route.label} />
            <span className="route-type">
              {route.borough}
              <i />
              {kindLabel(route.kind)}
            </span>
            <IconButton
              label={saved ? 'Remove saved route' : 'Save route'}
              aria-pressed={saved}
              onClick={() => toggle(route.id)}
            >
              <Bookmark size={20} fill={saved ? 'currentColor' : 'none'} />
            </IconButton>
          </div>
          <h1>{route.title}</h1>
          <div className="via">
            {route.via && <span>{route.via}</span>}
            {route.via && selection && <i />}
            {selection && (
              <button onClick={() => change({ tab: 'stops', layer: 'boardings', segment: '' })}>
                {selection.pattern.order.length} stops
                <ChevronRight size={14} />
              </button>
            )}
          </div>
        </div>
        <div id="analysis" className="analysis">
          <div className="tabs" role="group" aria-label="Route sections">
            {labels.map(([key, t]) => (
              <button
                key={key}
                aria-pressed={tab === key}
                onClick={() =>
                  change({
                    tab: key,
                    segment: '',
                    hour: -1,
                    day: 'all',
                    band: 'all',
                    metric: 'daily',
                    layer: key === 'stops' ? 'boardings' : 'route',
                    stop: key === 'stops' || key === 'schedule' ? page.stop : 0,
                  })
                }
              >
                {t}
              </button>
            ))}
          </div>
          <div className="mobile-date">
            <PeriodButton />
          </div>
          <div className="panel-body" key={route.id + tab}>
            {tab === 'service' && <PerformanceModes />}
            {tab === 'service' && page.layer === 'speeds' ? (
              selection && speeds.data ? (
                <SpeedPanel selection={selection} segments={segments} />
              ) : (
                <Loading {...(geo.error ? geo : speeds)} />
              )
            ) : tab === 'overview' || tab === 'service' ? (
              history.data ? (
                tab === 'overview' ? (
                  <Overview history={history.data} />
                ) : (
                  <Service history={history.data} />
                )
              ) : (
                <Loading {...history} />
              )
            ) : selection ? (
              tab === 'schedule' ? (
                <Schedule selection={selection} />
              ) : counts.error ? (
                <Loading {...counts} />
              ) : (
                <Stops selection={selection} counts={counts.data} />
              )
            ) : (
              <Loading {...geo} />
            )}
            <footer>
              <button className="link-btn" onClick={guide}>
                MTA Open Data
              </button>{' '}
              · Independent project by{' '}
              <a href={repo} rel="noreferrer" target="_blank">
                Andy Wu
              </a>
            </footer>
          </div>
        </div>
      </div>
      {selection ? (
        <MapView selection={selection} counts={counts.data} segments={segments} />
      ) : (
        <div className="map-zone placeholder">
          <Loading {...geo} message="Loading route…" />
        </div>
      )}
    </main>
  )
}

const savedKey = 'nyc-bus-explorer:saved:v1'
function getSaved(index: Index): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(savedKey) || '[]')
    if (Array.isArray(v)) return v.filter((k) => index.routes.some((r) => r.id === k))
  } catch {
    /* Storage may be disabled. */
  }
  return []
}
export default function App({ index }: { index: Index }) {
  const [page, setPage] = useState(() => parsePage(index, location.search))
  const [modal, show] = useState<'guide' | 'period' | SearchMode | null>(null)
  const [bookmarks, save] = useState(() => getSaved(index))
  const [toast, say] = useState('')
  const timer = useRef<number | undefined>(undefined)
  const notify = useCallback((msg: string) => {
    clearTimeout(timer.current)
    say(msg)
    timer.current = window.setTimeout(() => say(''), 2300)
  }, [])
  const route = index.routes.find((r) => r.id === page.route)!
  const change = useCallback(
    (patch: Partial<Page>, replace = false) => {
      const next = { ...page, ...patch }
      const url = urlFor(index, next)
      if (url !== location.search) {
        if (replace) window.history.replaceState(null, '', url)
        else window.history.pushState(null, '', url)
      }
      setPage(next)
    },
    [index, page],
  )
  const toggle = (id: string) => {
    const before = bookmarks.includes(id)
    const next = before ? bookmarks.filter((k) => k !== id) : [...bookmarks, id]
    save(next)
    try {
      localStorage.setItem(savedKey, JSON.stringify(next))
      notify(before ? 'Removed from saved routes' : 'Saved to your bus search')
    } catch {
      notify('Saved for this session only')
    }
  }
  useEffect(() => {
    const pop = () => {
      show(null)
      setPage(parsePage(index, location.search))
    }
    const quick = (e: KeyboardEvent) => {
      if (
        document.querySelector('dialog[open]') ||
        /input|textarea|select/i.test((e.target as Element)?.tagName)
      )
        return
      if (e.key === '/' || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k')) {
        e.preventDefault()
        show({ kind: 'explore' })
      }
    }
    window.addEventListener('popstate', pop)
    window.addEventListener('keydown', quick)
    return () => {
      window.removeEventListener('popstate', pop)
      window.removeEventListener('keydown', quick)
      clearTimeout(timer.current)
    }
  }, [index])
  useEffect(() => {
    document.title =
      (page.view === 'explore'
        ? route.label + ' · ' + route.title
        : page.view === 'compare'
          ? 'Compare routes'
          : 'Route rankings') + ' | NYC Bus Explorer'
    window.scrollTo({ top: 0 })
  }, [page.view, route])
  const close = () => show(null)
  return (
    <AppContext.Provider
      value={{
        index,
        page,
        route,
        change,
        search: (mode = { kind: 'explore' }) => show(mode),
        guide: () => show('guide'),
        period: () => show('period'),
        bookmarks,
        toggle,
        notify,
      }}
    >
      <Header />
      {page.view === 'explore' ? <Explorer /> : page.view === 'rankings' ? <Rankings /> : <Compare />}
      {modal === 'guide' ? (
        <Guide close={close} />
      ) : modal === 'period' ? (
        <PeriodDialog close={close} />
      ) : modal ? (
        <Search mode={modal} close={close} />
      ) : null}
      <div className={'toast' + (toast ? ' show' : '')} aria-live="polite">
        {toast}
      </div>
    </AppContext.Provider>
  )
}
