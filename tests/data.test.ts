import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  calendar,
  dayValues,
  departures,
  detail,
  medianGap,
  peak,
  rankings,
  sum,
  summarize,
  stopEstimate,
} from '../src/analytics'
import type { Counts, Geography, HistoryData, Index, RankingData, Timetable } from '../src/model'
import { clock, identify, timeText } from '../src/model'
import { answer, question } from '../src/questions'
import { defaults, matches, parsePage, urlFor } from '../src/state'
import { matchSegments } from '../src/segments'
import type { SegmentData } from '../src/segments'

const data = <T>(name: string): T => JSON.parse(readFileSync('public/data/' + name + '.json', 'utf8'))
const index = data<Index>('index')
const { routes, meta } = index
const table = data<RankingData>('rank')
const route = (id: string) => routes.find((r) => r.id === id)!
const initial = defaults(index)
const oct = { from: 10, to: 10 }

describe('MTA snapshot', () => {
  it('normalizes the IDs riders know without combining local and Select service', () => {
    for (const [query, id] of [
      ['Q06', 'Q6'],
      ['bx12+', 'BX12-SBS'],
      ['s79', 'S79-SBS'],
      ['M15 SBS', 'M15-SBS'],
      ['M15', 'M15'],
    ]) {
      expect(identify(routes, query)?.id).toBe(id)
    }
    expect(matches(route('M15-SBS'), 'East Village')).toBe(true)
    for (const r of routes) expect(identify(routes, r.label)?.id).toBe(r.id)
  })
  it('uses actual calendar dates in local reporting time', () => {
    expect(calendar(meta, initial).days).toEqual([261, 104])
    expect(calendar(meta, oct).days).toEqual([22, 9])
    expect(calendar(meta, { from: 2, to: 2 }).days).toEqual([20, 8])
    expect(clock(0)).toBe('12 AM')
    expect(clock(12)).toBe('12 PM')
    expect(clock(24)).toBe('12 AM')
    expect(timeText(25 * 60 + 2)).toBe('1:02 AM +1')
  })
  it('reproduces the independently queried S78 weekday/weekend result', () => {
    const s78 = route('S78')
    const wd = summarize(meta, s78, table.S78, oct, 'weekday')
    const we = summarize(meta, s78, table.S78, oct, 'weekend')
    expect(wd.total).toBe(63687)
    expect(we.total).toBe(14530)
    expect(wd.peak).toBe(7)
    expect(we.peak).toBe(16)
    expect(wd.peakValue).toBeCloseTo(5617 / 22)
    expect(we.peakValue).toBeCloseTo(1075 / 9)
    expect(summarize(meta, s78, table.S78, initial, 'weekend').peak).toBe(15)
  })
  it('counts transfers once and reconciles summaries with daily and weekday totals', () => {
    const h = data<HistoryData>('history/M15-SBS')
    const all = summarize(meta, route('M15-SBS'), h.months, initial)
    expect(all.total).toEqual(sum(h.rides))
    expect(all.total).toBe(7208290)
    expect(all.transfer).toBeCloseTo(sum(h.transfers) / all.total)
    const u = detail(meta, h, oct)
    expect(sum(u.daily)).toBe(701776)
    expect(sum(u.byDay.map((v, i) => v * u.count[i]))).toBeCloseTo(701776)
    expect(sum(dayValues(meta, h, '2026-10-18'))).toBe(u.daily[17])
    expect(peak([0, 0])).toBe(-1)
    expect(peak([1, 2, 2, 0])).toBe(1)
  })
  it('weights speeds and allows peak delivery over 100%', () => {
    const nov = { from: 11, to: 11 }
    const s = summarize(meta, route('M15-SBS'), table['M15-SBS'], nov, 'weekday')
    expect(s.speed).toBeCloseTo((18820.373726 + 33559.374127) / (2482.298603 + 4353.548897), 5)
    expect(s.wait).toBeCloseTo((5135 + 9787) / (6971 + 12020), 8)
    expect(s.journey).toBeNaN()
    expect(summarize(meta, route('S78'), table.S78, nov, 'weekday').delivery).toBeCloseTo(482 / 475)
    expect(summarize(meta, route('S78'), table.S78, nov, 'all', 'offPeak').delivery).toBeNaN()
  })
  it('excludes non-comparable fare data from ranking without suppressing service', () => {
    const ranks = rankings(meta, routes, table, initial)
    expect(ranks).toHaveLength(342)
    expect(ranks[0].route.id).toBe('M15-SBS')
    expect(ranks.every((x) => x.route.fare === x.route.id)).toBe(true)
    const q70 = summarize(meta, route('Q70-SBS'), table['Q70-SBS'], initial)
    expect(q70.daily).toBeNaN()
    expect(q70.speed).toBeGreaterThan(0)
    expect(table['Q52-SBS'].map((m) => m.h)).toEqual(table['Q53-SBS'].map((m) => m.h))
    expect(rankings(meta, routes, table, { ...initial, metric: 'speed' })).toHaveLength(345)
  })
  it('distinguishes missing APC estimates and zero', () => {
    const fixture: Counts = { 0: { 12: [null, [0, 3, 4], [13, 4, 4]] } }
    expect(stopEstimate(fixture, 0, 12, { from: 0, to: 0 }).total).toBeNaN()
    expect(stopEstimate(fixture, 0, 12, { from: 1, to: 1 }).total).toBe(0)
    expect(stopEstimate(fixture, 0, 12, { from: 0, to: 2 })).toEqual({
      total: 13,
      coverage: 7 / 8,
      months: 2,
    })
  })
  it('decodes actual departures at the first stop, including after midnight', () => {
    expect(departures([120, 9, 9, 20])).toEqual([120, 129, 138, 158])
    expect(medianGap([120, 129, 138, 158])).toEqual(9)
    const times = data<Timetable>('times/S78')
    const trip = data<Geography>('routes/S78').directions[1].paths[0]
    expect(departures(times[1][trip.order[0]][0]).length).toBeGreaterThan(60)
    expect(departures(times[1][trip.order.at(-1)!][0])).toEqual([])
  })
  it('maps only ordered, disjoint speed observations onto the actual paths', () => {
    let matches = 0
    for (const r of routes) {
      const g = data<Geography>('routes/' + r.id)
      const raw = data<SegmentData>('segments/' + r.id)
      for (const d of g.directions) {
        const segments = matchSegments(raw, g, d.paths[0], initial)
        if (segments.length) matches++
        expect(
          segments.every(
            (s, i) =>
              s.start < s.finish &&
              (!i || s.start >= segments[i - 1].finish) &&
              s.line.length > 1 &&
              s.trips > 0,
          ),
        ).toBe(true)
        if (r.id === 'S78' && d.id === 1) {
          expect(segments.reduce((t, s) => t + s.finish - s.start, 0)).toBe(114)
          expect(Math.min(...segments.map((s) => s.speed))).toBeCloseTo(7.1, 1)
        }
      }
    }
    expect(matches).toBeGreaterThan(650)
  })
})

describe('Search and sharing', () => {
  it('round-trips exploration, comparison and ranking links', () => {
    for (const url of [
      '?route=S78&month=2026-10&tab=stops&layer=boardings&dir=1&stop=200292',
      '?view=compare&compare=B62,Q6,M15-SBS&chart=month&day=weekend',
      '?view=rankings&area=Queens&hour=8&order=asc',
      '?route=M15-SBS&tab=service&layer=speeds&segment=405382-32523',
    ]) {
      const p = parsePage(index, url)
      expect(parsePage(index, urlFor(index, p))).toEqual(p)
    }
    expect(
      parsePage(index, '?route=bogus&from=2026-04&to=2026-01&hour=555&date=2026-02-31'),
    ).toMatchObject({ route: 'M15-SBS', from: 1, to: 4, hour: -1, date: '' })
  })
  it('turns supported questions into transparent route filters', () => {
    const q = (s: string) => question(s, index, initial)?.target
    expect(q('Which buses are busiest in Queens at 8 AM?')).toMatchObject({
      area: 'Queens',
      metric: 'daily',
      hour: 8,
    })
    expect(q('S78 weekends in October')).toMatchObject({ route: 'S78', from: 10, to: 10 })
    expect(q('M15 vs M15-SBS')).toMatchObject({ compare: ['M15', 'M15-SBS'] })
    expect(q('Fastest Brooklyn buses on weekends')).toMatchObject({
      day: 'weekend',
      area: 'Brooklyn',
      metric: 'speed',
    })
    expect(q('Where is the B62 slowest?')).toMatchObject({ route: 'B62', layer: 'speeds' })
    expect(q('B999 busiest time')).toBeUndefined()
  })
})

describe('Instant answers', () => {
  it('binds the reply to the actual query, route and period', () => {
    const q = (s: string) => answer(question(s, index, initial)!, index, initial, table)
    expect(q('When is the S78 busiest in October?')).toBe('Weekdays 7 AM · Weekends 4 PM')
    expect(q('S78 weekday ridership in October')).toBe('63,687 total · 2,895 per day')
    expect(q('S78 on weekends at 4 PM in October')).toContain('119 average boardings')
    expect(q('Which bus is busiest in Queens?')).toContain('Q25  14,323')
    expect(q('M15 vs M15-SBS')).toContain('19,749')
    expect(q('M15-SBS average speed')).toBe('7.8 mph')
    expect(q('Q70 weekend boardings')).toMatch(/Fare-free/)
    expect(question('S78 riders December 2026', index, initial)).toBeNull()
  })
})
