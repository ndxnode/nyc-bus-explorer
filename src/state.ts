import { boroughs, identify, kinds, metricLabels, fromISO } from './model'
import type { Index, Metric, Page, Route } from './model'

export function defaults(index: Index): Page {
  return {
    view: 'explore',
    route: 'M15-SBS',
    tab: 'overview',
    dir: 0,
    path: 0,
    stop: 0,
    sample: 0,
    chart: 'hour',
    day: 'all',
    band: 'all',
    metric: 'daily',
    layer: 'route',
    area: '',
    mapArea: '',
    kind: '',
    hour: -1,
    from: 0,
    to: index.meta.months.length - 1,
    compare: ['M15-SBS', 'M15'],
    segment: '',
    order: 'desc',
    date: '',
    filter: '',
  }
}
export function parsePage(index: Index, search: string): Page {
  const params = new URLSearchParams(search)
  const def = defaults(index)
  function pick<T extends string>(key: string, choices: readonly T[], fallback: T): T {
    const found = params.get(key)
    return choices.find((c) => c === found) ?? fallback
  }
  function integer(key: string, min: number, max: number, fallback: number) {
    const s = params.get(key)
    const n = Number(s)
    return s && Number.isInteger(n) && n >= min && n <= max ? n : fallback
  }
  const route = identify(index.routes, params.get('route') ?? '')?.id ?? def.route
  const compare = [
    ...new Set(
      (params.get('compare') ?? '')
        .split(',')
        .map((s) => identify(index.routes, s)?.id)
        .filter((s): s is string => !!s),
    ),
  ].slice(0, 3)
  const month = (k: string, fallback: number) => {
    const idx = index.meta.months.indexOf(params.get(k) ?? params.get('month') ?? '')
    return idx < 0 ? fallback : idx
  }
  const a = month('from', def.from),
    b = month('to', def.to)
  const from = Math.min(a, b),
    to = Math.max(a, b)
  const date = params.get('date') ?? ''
  const validDate =
    /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    date >= index.meta.start &&
    date <= index.meta.end &&
    !Number.isNaN(+fromISO(date)) &&
    fromISO(date).toISOString().slice(0, 10) === date &&
    date.slice(0, 7) >= index.meta.months[from] &&
    date.slice(0, 7) <= index.meta.months[to]
  return {
    route,
    compare: compare.length ? compare : def.compare,
    from,
    to,
    view: pick('view', ['explore', 'rankings', 'compare'], def.view),
    tab: pick('tab', ['overview', 'stops', 'schedule', 'service'], def.tab),
    chart: pick('chart', ['hour', 'day', 'month'], def.chart),
    dir: integer('dir', 0, 1, 0),
    path: integer('path', 0, 200, 0),
    stop: integer('stop', 0, 9999999, 0),
    sample: integer('sample', 0, 2, 0),
    day: pick('day', ['all', 'weekday', 'weekend'], def.day),
    band: pick('band', ['all', 'peak', 'offPeak'], def.band),
    metric: pick('metric', Object.keys(metricLabels) as Metric[], def.metric),
    segment: (params.get('segment') ?? '').slice(0, 17),
    layer: pick('layer', ['route', 'boardings', 'network', 'speeds'], def.layer),
    area: pick('area', boroughs, ''),
    mapArea: pick('mapArea', boroughs, ''),
    kind: pick('kind', kinds, ''),
    hour: integer('hour', 0, 23, -1),
    order: pick('order', ['asc', 'desc'], def.order),
    filter: (params.get('filter') ?? '').slice(0, 80),
    date: validDate ? date : '',
  }
}
export function urlFor(index: Index, state: Page) {
  const original = defaults(index)
  const params = new URLSearchParams()
  const keys: (keyof Page)[] =
    state.view === 'explore'
      ? [
          'route',
          'tab',
          'metric',
          'dir',
          'path',
          'stop',
          'sample',
          'chart',
          'day',
          'band',
          'hour',
          'date',
          'layer',
          'segment',
          'mapArea',
        ]
      : state.view === 'compare'
        ? ['view', 'compare', 'day', 'band', 'chart']
        : ['view', 'metric', 'day', 'hour', 'area', 'kind', 'order', 'band', 'filter']
  for (const key of keys) {
    if (key !== 'route' && String(state[key]) === String(original[key])) continue
    params.set(key, String(state[key]))
  }
  if (state.from === state.to) params.set('month', index.meta.months[state.from])
  else if (state.from !== original.from || state.to !== original.to) {
    params.set('from', index.meta.months[state.from])
    params.set('to', index.meta.months[state.to])
  }
  return '?' + params.toString()
}
export function openRoute(route: string): Partial<Page> {
  return {
    view: 'explore',
    route,
    segment: '',
    mapArea: '',
    metric: 'daily',
    tab: 'overview',
    dir: 0,
    path: 0,
    stop: 0,
    chart: 'hour',
    hour: -1,
    day: 'all',
    band: 'all',
    sample: 0,
    layer: 'route',
    date: '',
  }
}
export function matches(r: Route, query: string) {
  const norm = (s: string) =>
    s
      .toLowerCase()
      .replaceAll('+', 'sbs')
      .replace(/[^a-z0-9]/g, '')
  return [r.id, r.via, r.title, r.borough, ...r.areas].some((v) => norm(v).includes(norm(query)))
}
