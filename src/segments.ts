import type { Day, Geography, Pattern, Point, Range, ServiceBand } from './model'

type Sample = [miles: number, minutes: number, trips: number]
export type SegmentData = [start: number, end: number, series: (Sample | null)[]][]
export type Segment = {
  a: number
  b: number
  start: number
  finish: number
  name: string
  next: string
  key: string
  speed: number
  minutes: number
  miles: number
  trips: number
  months: number
  line: Point[]
}
export const speedColors = ['#d12e46', '#e57718', '#108673', '#1556cf']
export const speedColor = (mph: number) => speedColors[mph < 5 ? 0 : mph < 8 ? 1 : mph < 12 ? 2 : 3]

// Find the nearest point on a line in a local, latitude-adjusted coordinate
// plane. The fractional index lets two adjoining sections meet precisely.
function snap(points: Point[], x: number, y: number, start: number) {
  let best = Infinity,
    idx = 0
  let loc: Point = points[0]
  for (let i = Math.floor(start); i < points.length - 1; i++) {
    const [ax, ay] = points[i],
      [bx, by] = points[i + 1]
    const dx = (bx - ax) * 0.758,
      dy = by - ay
    const frac = Math.min(
      1,
      Math.max(0, ((x - ax) * 0.758 * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)),
    )
    if (i + frac < start) continue
    const px = ax + frac * (bx - ax),
      py = ay + frac * dy
    const distance = Math.hypot((px - x) * 0.758, py - y)
    if (distance < best) {
      best = distance
      idx = i + frac
      loc = [px, py]
    }
  }
  return { idx, loc, valid: best < 0.0016 }
}

function trim(line: Point[], start: Point, finish: Point) {
  const a = snap(line, start[0], start[1], 0)
  const b = snap(line, finish[0], finish[1], a.idx + 0.000001)
  if (!a.valid || !b.valid || a.idx >= b.idx) return []
  return [a.loc, ...line.slice(Math.floor(a.idx) + 1, Math.ceil(b.idx)), b.loc]
}

export function matchSegments(
  raw: SegmentData,
  geo: Geography,
  pattern: Pattern,
  range: Range & { day: Day; band: ServiceBand },
) {
  const spans: Segment[] = []
  for (const [a, b, series] of raw) {
    const start = pattern.order.indexOf(a),
      finish = pattern.order.indexOf(b, start + 1)
    if (start < 0 || finish < 0 || a === b) continue
    let miles = 0,
      minutes = 0,
      trips = 0
    const months = new Set<number>()
    for (let i = range.from * 4; i < (range.to + 1) * 4; i++) {
      const row = series[i]
      if (!row) continue
      if (range.day !== 'all' && (range.day === 'weekend') !== i % 4 >= 2) continue
      if (range.band !== 'all' && (range.band === 'offPeak') !== (i % 2 === 1)) continue
      miles += row[0]
      minutes += row[1]
      trips += row[2]
      months.add(Math.floor(i / 4))
    }
    if (!trips || !minutes) continue
    const [name, x1, y1] = geo.stops[a],
      [next, x2, y2] = geo.stops[b]
    const line = trim(pattern.line, [x1, y1], [x2, y2])
    if (!line.length) continue
    spans.push({
      a,
      b,
      start,
      finish,
      name,
      next,
      key: a + '-' + b,
      speed: (miles * 60) / minutes,
      minutes: minutes / trips,
      miles: miles / trips,
      trips,
      months: months.size,
      line,
    })
  }
  // Variants can report overlapping pairs. Choose a disjoint chain with the
  // most stop-to-stop links covered, then prefer more observations per link.
  spans.sort((a, b) => a.finish - b.finish || a.start - b.start || a.a - b.a)
  const best = [{ coverage: 0, weight: 0, items: [] as Segment[] }]
  for (const s of spans) {
    const before = best[spans.findLastIndex((p) => p.finish <= s.start) + 1]
    const count = s.finish - s.start
    const option = {
      coverage: before.coverage + count,
      weight: before.weight + count * s.trips,
      items: [...before.items, s],
    }
    const prior = best.at(-1)!
    best.push(
      option.coverage > prior.coverage ||
        (option.coverage === prior.coverage && option.weight > prior.weight)
        ? option
        : prior,
    )
  }
  return best.at(-1)!.items
}
