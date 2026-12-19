import { rankings, summarize } from './analytics'
import {
  boroughs,
  clock,
  dateLabel,
  dayLabels,
  identify,
  metricLabels,
  rangeLabel,
  format,
  metricValue,
  fromISO,
} from './model'
import type { Day, Index, Metric, Page, Route, RankingData } from './model'
import { openRoute } from './state'

type Intent = 'rank' | 'compare' | 'peak' | 'metric' | 'navigate' | 'total'
type Question = { title: string; scope: string; target: Partial<Page>; intent: Intent; metric: Metric }

// Translate a small, explicit set of questions into the same filters exposed
// by the UI. We show the interpreted scope before the user opens the result.
export function question(text: string, index: Index, page: Page): Question | null {
  const s = text.toLowerCase().trim()
  if (!s) return null
  const matches = Array.from(
    s.matchAll(/\b(?:sim|bxm?|bm?|qm?|m|s|x)\s?-?\d{1,3}[a-z]?(?:[\s-]*sbs|\+)?(?![a-z0-9])/gi),
  )
  const routes: Route[] = []
  for (const m of matches) {
    const r = identify(index.routes, m[0])
    if (!r) return null
    if (!routes.includes(r)) routes.push(r)
  }
  const area = boroughs.find((k) => s.includes(k.toLowerCase())) ?? ''
  const kind = /\bexpress\b/.test(s)
    ? 'Express'
    : /\b(sbs|select bus)\b/.test(s)
      ? 'SBS'
      : /\blocal\b/.test(s)
        ? 'Local/Limited'
        : ''
  const day: Day =
    /weekends?|sundays?|saturdays?/.test(s) && !/weekday/.test(s)
      ? 'weekend'
      : /weekday/.test(s) && !/weekend/.test(s)
        ? 'weekday'
        : 'all'
  const timed = s.match(/\b(1[0-2]|[1-9])(?::[0-5]\d)?\s*([ap])\.?m\b/)
  const hour = timed ? (Number(timed[1]) % 12) + (timed[2] === 'p' ? 12 : 0) : -1
  const metric: Metric = /speed|fast|slow|mph/.test(s)
    ? 'speed'
    : /spac|reliab|evenly|regular|assessment/.test(s)
      ? 'wait'
      : /deliver|cancel|missing|missed|ran the/.test(s)
        ? 'delivery'
        : /transfer/.test(s)
          ? 'transfer'
          : /wait/.test(s)
            ? 'extraWait'
            : /travel time/.test(s)
              ? 'extraRide'
              : /on.time|journey|punctual/.test(s)
                ? 'journey'
                : 'daily'
  const demand =
    /busiest|popular|riders?|busy|quietest|boardings?|rank|crowd|ridership|passengers?/.test(s)
  const ask =
    demand ||
    /most|least|biggest|peak|how many|what time|compare|weekday|weekend|when|how often|frequency|departures?|stops?|schedule|performance|versus|\bvs\b/.test(
      s,
    ) ||
    metric !== 'daily' ||
    hour >= 0
  if (!ask && routes.length < 2) return null
  if (!routes.length && metric === 'daily' && !demand) return null
  const month = index.meta.months.findIndex((v) => {
    const long = fromISO(v).toLocaleDateString('en-US', { month: 'long', timeZone: 'UTC' }).toLowerCase()
    return new RegExp('\\b(' + long + '|' + long.slice(0, 3) + ')\\b').test(s)
  })
  const year = s.match(/\b20\d\d\b/)?.[0]
  if (year && (month < 0 || index.meta.months[month].slice(0, 4) !== year)) return null
  const period = month === -1 ? { from: page.from, to: page.to } : { from: month, to: month }
  const dates = rangeLabel(index.meta, period)
  const journey = ['journey', 'extraWait', 'extraRide'].includes(metric)
  const applicableDay = journey ? 'all' : day
  const order = /slow|worst|least|quiet|fewest|lowest|shortest/.test(s) ? 'asc' : 'desc'
  const result = (
    title: string,
    scope: string,
    target: Partial<Page>,
    intent: Intent = 'navigate',
  ): Question => ({
    title,
    scope: scope + ' · ' + dates,
    target: { ...target, ...period },
    intent,
    metric,
  })
  if (routes.length > 1) {
    const selected = routes.slice(0, 3)
    return result(
      'Compare ' + selected.map((r) => r.label).join(' and '),
      dayLabels[applicableDay],
      {
        view: 'compare',
        compare: selected.map((r) => r.id),
        day: applicableDay,
        band: 'all',
        chart: 'hour',
      },
      'compare',
    )
  }
  if (!routes.length) {
    const title =
      (hour >= 0 && metric === 'daily' ? 'Boardings at ' + clock(hour) : metricLabels[metric]) +
      ' · ' +
      (order === 'asc' ? 'lowest first' : 'highest first')
    return result(
      title,
      [area || 'All boroughs', kind, dayLabels[applicableDay]].filter(Boolean).join(' · '),
      {
        view: 'rankings',
        area,
        kind,
        metric,
        day: applicableDay,
        hour: metric === 'daily' ? hour : -1,
        order,
        filter: '',
        band: 'all',
      },
      'rank',
    )
  }
  const r = routes[0]
  const base = openRoute(r.id)
  if (/schedule|departure|how often|timetable|frequency/.test(s)) {
    const sample = /sunday/.test(s) ? 2 : /saturday|weekend/.test(s) ? 1 : 0
    return {
      title: r.label + ' scheduled departures',
      scope: 'Sample timetable · ' + dateLabel(index.meta.dates[sample]),
      target: { ...base, tab: 'schedule', sample },
      intent: 'navigate',
      metric,
    }
  }
  if (/\bstops?\b/.test(s))
    return result(r.label + ' stop estimates', 'Boardings by stop', {
      ...base,
      tab: 'stops',
      layer: 'boardings',
    })
  if (metric === 'speed' && /slow|where|segment|stretch/.test(s))
    return result(r.label + ' · Speeds between stops', dayLabels[day], {
      ...base,
      tab: 'service',
      layer: 'speeds',
      day,
    })
  if (metric !== 'daily')
    return result(
      r.label + ' · ' + metricLabels[metric],
      dayLabels[applicableDay],
      { ...base, tab: metric === 'transfer' ? 'overview' : 'service', metric, day: applicableDay },
      'metric',
    )
  if (hour >= 0)
    return result(
      r.label + ' · Boardings at ' + clock(hour),
      dayLabels[day],
      { ...base, day, hour },
      'metric',
    )
  if (
    !/busiest|peak|when|what time|busy|crowd/.test(s) &&
    /how many|riders?|ridership|boardings?|passengers?|total/.test(s)
  )
    return result(r.label + ' · Recorded boardings', dayLabels[day], { ...base, day }, 'total')
  return result(r.label + ' · Busiest hours', 'Weekdays and weekends', { ...base }, 'peak')
}

export function answer(query: Question, index: Index, page: Page, table: RankingData): string {
  const p = { ...page, ...query.target }
  const meta = index.meta
  const route = (id: string) => index.routes.find((r) => r.id === id)!
  if (query.intent === 'navigate') return ''
  if (query.intent === 'rank') {
    const routes = index.routes.filter(
      (r) => (!p.area || r.borough === p.area) && (!p.kind || r.kind === p.kind),
    )
    const sorted = rankings(meta, routes, table, p)
    if (!sorted.length) return 'No comparable observations'
    return sorted
      .slice(0, 3)
      .map((v) => v.route.label + '  ' + metricValue(query.metric, v.value))
      .join('   ·   ')
  }
  if (query.intent === 'compare') {
    return (
      metricLabels[query.metric] +
      ' · ' +
      p.compare
        .map((id) => {
          const r = route(id)
          const s = summarize(meta, r, table[id], p, p.day)
          const limited = r.fare !== r.id && (query.metric === 'transfer' || query.metric === 'daily')
          return r.label + '  ' + (limited ? '—' : metricValue(query.metric, s[query.metric]))
        })
        .join('   ·   ')
    )
  }
  const selected = route(p.route)
  const report = (day: Day) => summarize(meta, selected, table[p.route], p, day, p.band, p.hour)
  const fare = query.metric === 'daily' || query.metric === 'transfer'
  if (fare && !selected.fare) return 'Fare-free route · see stop estimates'
  const prefix = selected.fare !== selected.id && fare ? 'Q52 + Q53 combined · ' : ''
  if (query.intent === 'peak') {
    const period = (day: Day) => {
      const peak = report(day).peak
      return peak < 0 ? 'no boardings' : clock(peak)
    }
    return prefix + 'Weekdays ' + period('weekday') + ' · Weekends ' + period('weekend')
  }
  const value = report(p.day)
  if (query.intent === 'total')
    return prefix + format(value.total) + ' total · ' + format(value.daily) + ' per day'
  const metric = query.metric
  if (!Number.isFinite(value[metric])) return 'No comparable observations'
  return (
    prefix +
    metricValue(metric, value[metric]) +
    (metric === 'daily' ? ' average boardings in that hour' : '')
  )
}
