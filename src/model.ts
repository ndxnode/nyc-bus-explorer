export type Route = {
  id: string
  label: string
  title: string
  via: string
  borough: string
  kind: 'SBS' | 'Express' | 'Local/Limited'
  fare: string | null
  stopCount: number
  areas: string[]
}

export type Meta = {
  start: string
  end: string
  months: string[]
  dates: string[]
  segmentRows: number
  inputRows: number
  routeHours: number
  hours: number
  stopRows: number
  stopSamples: number
  trips: number
  stops: number
  faresInScope: number
}
export type Index = { routes: Route[]; meta: Meta }
export type Point = [number, number]
export type Stop = [name: string, lng: number, lat: number]
export type Pattern = { headsign: string; order: number[]; line: Point[] }
export type Direction = { id: number; trips: number[]; paths: Pattern[] }
export type Geography = { directions: Direction[]; stops: Record<string, Stop> }
export type StationIndex = Record<string, [string, string[]]>
export type Network = Record<string, Point[][]>
export type Timetable = Record<number, Record<number, number[][]>>
export type Counts = Record<
  number,
  Record<number, ([n: number, valid: number, reported: number] | null)[]>
>

// Weekdays and weekends each contain a peak row and an off-peak row, in that order.
export type PerformanceRow = [
  miles: number,
  hours: number,
  passing: number,
  assessed: number,
  actual: number,
  planned: number,
]
export type JourneyRow = [weight: number, extraWait: number, extraTrip: number, withinFive: number]
export type Month = {
  h: [number[], number[]]
  x: [number, number]
  p: PerformanceRow[]
  j: JourneyRow[]
}
export type HistoryData = { rides: number[]; transfers: number[]; months: Month[] }
export type RankingData = Record<string, Month[]>
export type Day = 'all' | 'weekday' | 'weekend'
export type ServiceBand = 'all' | 'peak' | 'offPeak'
export type Range = { from: number; to: number }
export type ChartType = 'hour' | 'day' | 'month'
export type Metric =
  'daily' | 'speed' | 'wait' | 'delivery' | 'transfer' | 'journey' | 'extraWait' | 'extraRide'
export type Tab = 'overview' | 'stops' | 'schedule' | 'service'
export type View = 'explore' | 'rankings' | 'compare'
export type Layer = 'route' | 'boardings' | 'network' | 'speeds'
export type Page = Range & {
  view: View
  route: string
  tab: Tab
  dir: number
  path: number
  stop: number
  sample: number
  chart: ChartType
  day: Day
  band: ServiceBand
  metric: Metric
  layer: Layer
  area: string
  mapArea: string
  kind: string
  hour: number
  compare: string[]
  order: 'asc' | 'desc'
  date: string
  filter: string
  segment: string
}
export type Change = (updates: Partial<Page>, replace?: boolean) => void
export const repo = 'https://github.com/ndxnode/nyc-bus-explorer'
export const boroughs = ['Bronx', 'Brooklyn', 'Manhattan', 'Queens', 'Staten Island']
export const kinds = ['Local/Limited', 'SBS', 'Express']
export const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
export const daysLong = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
export const metricLabels: Record<Metric, string> = {
  daily: 'Daily boardings',
  speed: 'Average speed',
  wait: 'Wait assessment',
  delivery: 'Service delivered',
  transfer: 'Transfer share',
  journey: 'Journey performance',
  extraWait: 'Extra wait',
  extraRide: 'Extra travel time',
}
export const dayLabels: Record<Day, string> = {
  all: 'All days',
  weekday: 'Weekdays',
  weekend: 'Weekends',
}
export const bandLabels: Record<ServiceBand, string> = {
  all: 'All hours',
  peak: 'Peak hours',
  offPeak: 'Off-peak',
}
export const kindLabel = (k: string) =>
  k === 'SBS' ? 'Select Bus Service' : k === 'Local/Limited' ? 'Local / Limited' : k
export const numeric = new Intl.Collator('en', { numeric: true, sensitivity: 'base' })
export const natural = (a: Route, b: Route) => numeric.compare(a.label, b.label)
export const format = (n: number, places = 0) =>
  Number.isFinite(n)
    ? n.toLocaleString('en-US', { minimumFractionDigits: places, maximumFractionDigits: places })
    : '—'
export const compact = (x: number) =>
  x >= 1000000 ? format(x / 1e6, 2) + 'M' : x >= 1000 ? format(x / 1000, 1) + 'k' : format(x)
export const clock = (h: number, terse = false) =>
  Number.isFinite(h) && h >= 0
    ? String(h % 12 || 12) + (terse ? (h % 24 < 12 ? 'a' : 'p') : h % 24 < 12 ? ' AM' : ' PM')
    : '—'
export const timeText = (n: number) => {
  const h = Math.floor(n / 60)
  return (
    String(h % 12 || 12) +
    ':' +
    String(n % 60).padStart(2, '0') +
    (h % 24 < 12 ? ' AM' : ' PM') +
    (h >= 24 ? ' +1' : '')
  )
}
export const fromISO = (s: string) => new Date(s + (s.length === 7 ? '-01' : '') + 'T00:00:00Z')
export const dateLabel = (s: string, withYear = true) =>
  fromISO(s).toLocaleDateString('en-US', {
    month: 'short',
    day: s.length === 7 ? undefined : 'numeric',
    year: withYear ? 'numeric' : undefined,
    timeZone: 'UTC',
  })
export const rangeLabel = (meta: Meta, { from, to }: Range) =>
  from === to
    ? dateLabel(meta.months[from])
    : dateLabel(meta.months[from], meta.months[from].slice(0, 4) !== meta.months[to].slice(0, 4)) +
      ' – ' +
      dateLabel(meta.months[to])
export const metricValue = (metric: Metric, value: number) => {
  if (!Number.isFinite(value)) return '—'
  if (metric === 'speed') return format(value, 1) + ' mph'
  if (metric === 'daily') return format(value)
  if (metric === 'extraWait' || metric === 'extraRide') return format(value, 1) + ' min'
  return format(value * 100, 1) + '%'
}
export const routeKey = (s: string) =>
  s
    .trim()
    .toUpperCase()
    .replace(/[\s-]/g, '')
    .replace(/\+$/, 'SBS')
    .replace(/^Q0([6789])$/, 'Q$1')
export function identify(routes: Route[], text: string) {
  const key = routeKey(text)
  return routes.find((r) => routeKey(r.id) === key) ?? routes.find((r) => routeKey(r.id) === key + 'SBS')
}
export const stopLabel = (name: string) =>
  name
    .split('/')
    .filter((v, i, a) => !i || a[i - 1] !== v)
    .join(' / ')
export const swatches = ['#2051ee', '#e57924', '#047f72']
