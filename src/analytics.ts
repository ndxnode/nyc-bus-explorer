import type { Counts, Day, HistoryData, Meta, Month, Range, Route, ServiceBand } from './model'
import { fromISO } from './model'

export const sum = (xs: number[]) => xs.reduce((x, y) => x + y, 0)
const ratio = (n: number, d: number) => (d > 0 ? n / d : NaN)
const hours = () => Array<number>(24).fill(0)
export function peak(values: number[]) {
  const max = Math.max(...values)
  return max > 0 ? values.indexOf(max) : -1
}

const calendarCache = new Map<string, { days: number[]; first: number; end: number }>()
export function calendar(meta: Meta, range: Range) {
  const key = meta.months[range.from] + '_' + meta.months[range.to]
  const existing = calendarCache.get(key)
  if (existing) return existing
  const base = fromISO(meta.start).getTime()
  const start = fromISO(meta.months[range.from])
  const finish = fromISO(meta.months[range.to])
  finish.setUTCMonth(finish.getUTCMonth() + 1)
  const first = (start.getTime() - base) / 86400000
  const end = (finish.getTime() - base) / 86400000
  const days = [0, 0]
  for (let i = 0; i < end - first; i++) days[(start.getUTCDay() + 6 + i) % 7 >= 5 ? 1 : 0]++
  const result = { days, first, end }
  calendarCache.set(key, result)
  return result
}

export function summarize(
  meta: Meta,
  route: Route,
  months: Month[],
  range: Range,
  day: Day = 'all',
  band: ServiceBand = 'all',
  hour = -1,
) {
  const { days } = calendar(meta, range)
  const which = day === 'all' ? [0, 1] : [day === 'weekday' ? 0 : 1]
  const periods = band === 'all' ? [0, 1] : [band === 'peak' ? 0 : 1]
  const n = sum(which.map((i) => days[i]))
  const h = hours()
  let xfers = 0,
    miles = 0,
    duration = 0,
    pass = 0,
    assessed = 0,
    ran = 0,
    planned = 0
  let customers = 0,
    waitTime = 0,
    travelTime = 0,
    ontime = 0,
    reported = 0,
    speedMonths = 0,
    waitMonths = 0,
    deliveryMonths = 0
  for (let m = range.from; m <= range.to; m++) {
    const row = months[m]
    let speedOk = false,
      waitOk = false,
      deliveryOk = false
    for (const w of which) {
      row.h[w].forEach((v, i) => {
        h[i] += v
      })
      xfers += row.x[w]
      for (const p of periods) {
        const [mi, hrs, ok, trips, actual, sched] = row.p[w * 2 + p]
        miles += mi
        duration += hrs
        pass += ok
        assessed += trips
        ran += actual
        planned += sched
        speedOk ||= hrs > 0
        waitOk ||= trips > 0
        deliveryOk ||= sched > 0
      }
    }
    speedMonths += Number(speedOk)
    waitMonths += Number(waitOk)
    deliveryMonths += Number(deliveryOk)
    let covered = false
    for (const p of periods) {
      const [count, wait, travel, success] = row.j[p]
      customers += count
      waitTime += wait
      travelTime += travel
      ontime += success
      covered ||= count > 0
    }
    reported += Number(covered)
  }
  const total = route.fare ? sum(h) : NaN
  const hourly = h.map((v) => (route.fare ? v / n : NaN))
  const daily = hour < 0 ? total / n : hourly[hour]
  // Passenger journey estimates are not broken out by day type.
  const journeyAvailable = day === 'all'
  return {
    n,
    total,
    daily,
    hourly,
    peak: peak(hourly),
    peakValue: Math.max(...hourly),
    transfer: ratio(xfers, total),
    xfers: route.fare ? xfers : NaN,
    speed: ratio(miles, duration),
    wait: ratio(pass, assessed),
    delivery: ratio(ran, planned),
    journey: journeyAvailable ? ratio(ontime, customers) : NaN,
    extraWait: journeyAvailable ? ratio(waitTime, customers) : NaN,
    extraRide: journeyAvailable ? ratio(travelTime, customers) : NaN,
    reported,
    speedMonths,
    waitMonths,
    deliveryMonths,
    miles,
    duration,
    pass,
    assessed,
    ran,
    planned,
  }
}
export type Summary = ReturnType<typeof summarize>

// Date filters applied to hourly fare observations only. Schedules and stop estimates
// have separate reporting grains and are never silently substituted for fare data.
export function detail(meta: Meta, history: HistoryData, range: Range) {
  const { first, end } = calendar(meta, range)
  const start = (fromISO(meta.start).getUTCDay() + 6) % 7
  const grid = Array.from({ length: 7 }, hours)
  const count = Array<number>(7).fill(0)
  const daily: number[] = []
  if (history.rides.length) {
    for (let i = first; i < end; i++) {
      const w = (start + i) % 7
      count[w]++
      let total = 0
      for (let h = 0; h < 24; h++) {
        const v = history.rides[i * 24 + h]
        grid[w][h] += v
        total += v
      }
      daily.push(total)
    }
  }
  const heat = grid.map((r, j) => r.map((v) => ratio(v, count[j])))
  return { heat, daily, byDay: heat.map(sum), first, count }
}
export const isoDay = (meta: Meta, offset: number) =>
  new Date(fromISO(meta.start).getTime() + offset * 86400000).toISOString().slice(0, 10)
export function dayValues(meta: Meta, history: HistoryData, date: string) {
  const offset = (fromISO(date).getTime() - fromISO(meta.start).getTime()) / 86400000
  return history.rides.slice(offset * 24, (offset + 1) * 24)
}
export function stopEstimate(data: Counts | undefined, dir: number, id: number, range: Range) {
  const items = data?.[dir]?.[id]?.slice(range.from, range.to + 1).filter((x) => x !== null) ?? []
  const measured = sum(items.map((v) => v[1]))
  const expected = sum(items.map((v) => v[2]))
  return {
    total: items.length ? sum(items.map((v) => v[0])) : NaN,
    coverage: ratio(measured, expected),
    months: items.length,
  }
}
export function departures(deltas: number[] | undefined) {
  let total = 0
  return deltas?.map((gap) => (total += gap)) ?? []
}
export function medianGap(times: number[]) {
  if (times.length < 2) return NaN
  const gaps = times
    .slice(1)
    .map((v, i) => v - times[i])
    .sort((a, b) => a - b)
  return (gaps[(gaps.length - 1) >> 1] + gaps[gaps.length >> 1]) / 2
}
export function rankings(
  meta: Meta,
  routes: Route[],
  data: Record<string, Month[]>,
  opts: Range & {
    day: Day
    band: ServiceBand
    hour: number
    metric: keyof Pick<
      Summary,
      'daily' | 'speed' | 'wait' | 'delivery' | 'transfer' | 'journey' | 'extraWait' | 'extraRide'
    >
    order: 'asc' | 'desc'
  },
) {
  const entries = routes
    .map((route) => {
      const s = summarize(meta, route, data[route.id], opts, opts.day, opts.band, opts.hour)
      const perRoute = route.id === route.fare
      const value =
        !perRoute && (opts.metric === 'daily' || opts.metric === 'transfer') ? NaN : s[opts.metric]
      return { route, s, value }
    })
    .filter((r) => Number.isFinite(r.value))
  return entries.sort(
    (a, b) =>
      (opts.order === 'desc' ? b.value - a.value : a.value - b.value) ||
      a.route.id.localeCompare(b.route.id, 'en', { numeric: true }),
  )
}
