import { boroughs, clock, dateLabel, dayLabels, identify, metricLabels, rangeLabel } from './model'
import type { Day, Index, Metric, Page, Route } from './model'
import { openRoute } from './state'

// Translate a small, explicit set of questions into the same filters exposed
// by the UI. We show the interpreted scope before the user opens the result.
export function question(text: string, index: Index, page: Page) {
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
  const timed = s.match(/\b(1[0-2]|[1-9])(?::00)?\s*([ap])\.?m\b/)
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
  const ask =
    /busiest|most|least|biggest|popular|crowd|peak|riders?|ridership|boardings?|quiet|how many|what time|compare|fastest|slowest|rank|weekday|weekend|when|frequency|departures?|stops?|schedule|performance|versus|\bvs\b/.test(
      s,
    ) ||
    metric !== 'daily' ||
    hour >= 0
  if (!ask && routes.length < 2) return null
  if (
    routes.length === 0 &&
    metric === 'daily' &&
    !/busiest|popular|riders?|quietest|boardings?|rank|crowd|ridership/.test(s)
  )
    return null
  const month = index.meta.months.findIndex((v) =>
    new RegExp('\\b' + dateLabel(v, false).toLowerCase() + '[a-z]*\\b').test(s),
  )
  const period = month === -1 ? { from: page.from, to: page.to } : { from: month, to: month }
  const dates = rangeLabel(index.meta, period)
  const journey = ['journey', 'extraWait', 'extraRide'].includes(metric)
  const applicableDay = journey ? 'all' : day
  const order = /slow|worst|least|quiet|fewest|lowest|shortest/.test(s) ? 'asc' : 'desc'
  const result = (title: string, scope: string, target: Partial<Page>) => ({
    title,
    scope: scope + ' · ' + dates,
    target: { ...target, ...period },
  })
  if (routes.length > 1) {
    const selected = routes.slice(0, 3)
    return result('Compare ' + selected.map((r) => r.label).join(' and '), dayLabels[applicableDay], {
      view: 'compare',
      compare: selected.map((r) => r.id),
      day: applicableDay,
      band: 'all',
    })
  }
  if (!routes.length) {
    const title =
      metricLabels[metric] +
      (metric === 'daily' && hour >= 0 ? ' at ' + clock(hour) : '') +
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
    )
  }
  const r = routes[0]
  const base = openRoute(r.id)
  if (/schedule|departure|how often|timetable|frequency/.test(s)) {
    const sample = /sunday/.test(s) ? 2 : /saturday|weekend/.test(s) ? 1 : 0
    return {
      title: r.label + ' scheduled departures',
      scope: 'Sample timetable · ' + dateLabel(index.meta.dates[sample]),
      target: { ...base, tab: 'schedule' as const, sample },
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
  if (metric !== 'daily' && metric !== 'transfer')
    return result(r.label + ' · ' + metricLabels[metric], dayLabels[applicableDay], {
      ...base,
      tab: 'service',
      metric,
      day: applicableDay,
    })
  return result(
    r.label +
      ' · ' +
      (metric === 'transfer'
        ? 'Transfer share'
        : hour === -1
          ? 'Busiest hours'
          : 'Boardings at ' + clock(hour)),
    'Weekdays and weekends',
    { ...base, hour },
  )
}
