import { useMemo, useState } from 'react'
import { ArrowDown, ArrowRight, ArrowUp, ArrowUpRight, Plus, Search, X } from 'lucide-react'
import { useApp } from './context'
import { downloadCsv, Export, IconButton, Loading, PeriodButton, RouteChip, Select } from './controls'
import {
  bandLabels,
  boroughs,
  clock,
  dateLabel,
  dayLabels,
  kindLabel,
  kinds,
  metricLabels,
  metricValue,
  rangeLabel,
  swatches,
} from './model'
import type { Day, Metric, RankingData, ServiceBand } from './model'
import { rankings, summarize } from './analytics'
import { useData } from './data'
import { matches, openRoute } from './state'
import { hourLabels, hourTicks, Legend, Trend } from './Chart'

const journey = (m: Metric) => ['journey', 'extraWait', 'extraRide'].includes(m)
const findMetric = (m: Metric) => m === 'daily' || m === 'transfer'
const rankNotes: Record<Metric, string> = {
  daily: 'Mean boardings per selected calendar day. Non-service days count toward the average.',
  speed: 'Total miles traveled divided by total operating hours, including time at stops.',
  wait: 'Share of intervals meeting the MTA spacing standard. Higher values mean more regular service.',
  delivery:
    'Observed buses divided by scheduled buses during peak hours. Extra service can exceed 100%.',
  transfer: 'Share of recorded boardings that were transfers from another service.',
  journey: 'Share of customer journeys completed within five minutes of the scheduled time.',
  extraWait: 'Average time beyond the scheduled wait, weighted by the number of customers.',
  extraRide: 'Average additional travel time on the bus, weighted by the number of customers.',
}
const choices = (all: string, list: string[]) =>
  [['', all], ...list.map((s) => [s, s])] as [string, string][]
const hourOptions = [['-1', 'All hours'], ...hourLabels.map((v, i) => [String(i), v])] as [
  string,
  string,
][]
export function Rankings() {
  const { page, index, change, route } = useApp()
  const { meta } = index
  const [limit, show] = useState(50)
  const table = useData<RankingData>('rank')
  const { area, kind, metric, order, filter } = page
  const hour = metric === 'daily' ? page.hour : -1
  const day = journey(metric) ? 'all' : page.day
  const band = metric === 'delivery' ? 'peak' : findMetric(metric) ? 'all' : page.band
  const rows = useMemo(() => {
    if (!table.data) return []
    const available = index.routes.filter(
      (r) => (!area || r.borough === area) && (!kind || r.kind === kind),
    )
    return rankings(meta, available, table.data, { ...page, day, band, hour })
  }, [area, kind, day, band, hour, page, table.data, meta, index.routes])
  const visible = rows
    .map((r, i) => ({ ...r, rank: i + 1 }))
    .filter(({ route: r }) => matches(r, filter))
  const max = Math.max(...rows.map((r) => r.value))
  const label = metric === 'daily' && hour >= 0 ? clock(hour) + ' boardings' : metricLabels[metric]
  function exportRanks() {
    downloadCsv('nyc-bus-' + metric + '-' + meta.months[page.from] + '-' + meta.months[page.to], [
      [
        'rank',
        'route',
        'description',
        'borough',
        'service',
        'from',
        'through',
        'days',
        'band',
        'hour_start',
        'metric',
        'value',
        'unit',
      ],
      ...visible.map(({ route: r, value, rank }) => [
        rank,
        r.label,
        r.title,
        r.borough,
        r.kind,
        meta.months[page.from],
        meta.months[page.to],
        day,
        band,
        hour < 0 ? 'all' : hour,
        metric,
        value,
        metric === 'daily'
          ? 'boardings/day'
          : metric === 'speed'
            ? 'mph'
            : metric.startsWith('extra')
              ? 'minutes'
              : 'share',
      ]),
    ])
  }
  return (
    <main className="report rankings">
      <div className="report-title">
        <div>
          <h1>Route rankings</h1>
          <p>Find the busiest, fastest and most reliable buses in New York City.</p>
        </div>
        <PeriodButton />
      </div>
      <div className="rank-panel">
        <div className="toolbar">
          <Select
            label="Rank by"
            value={metric}
            options={metricLabels}
            onChange={(k) =>
              change({
                metric: k as Metric,
                order: 'desc',
                band: 'all',
                hour: -1,
                day: journey(k as Metric) ? 'all' : page.day,
              })
            }
          />
          <Select
            label="Borough"
            value={area}
            options={choices('All boroughs', boroughs)}
            onChange={(v) => change({ area: v })}
          />
          <Select
            label="Service type"
            value={kind}
            options={choices('All services', kinds)}
            onChange={(v) => change({ kind: v })}
          />
          {!journey(metric) && (
            <Select
              label="Days"
              value={day}
              options={dayLabels}
              onChange={(v) => change({ day: v as Day })}
            />
          )}
          {metric === 'daily' ? (
            <Select
              label="Hour"
              value={hour}
              options={hourOptions}
              onChange={(v) => change({ hour: +v })}
            />
          ) : (
            !findMetric(metric) &&
            metric !== 'delivery' && (
              <Select
                label="Hours"
                options={bandLabels}
                value={band}
                onChange={(v) => change({ band: v as ServiceBand })}
              />
            )
          )}
          <button
            className="link-btn"
            onClick={() =>
              change({
                metric: 'daily',
                area: '',
                kind: '',
                day: 'all',
                band: 'all',
                hour: -1,
                order: 'desc',
                filter: '',
              })
            }
          >
            Reset
          </button>
        </div>
        <p className="minor">
          {rankNotes[metric]}{' '}
          {findMetric(metric) ? 'Shared Q52/Q53 fare figures and the free Q70 are excluded. ' : ''}
          Missing observations are omitted.
        </p>
      </div>
      {!table.data ? (
        <Loading {...table} />
      ) : (
        <>
          <div className="rank-title row">
            <h2>{visible.length} routes</h2>
            <div className="small-search">
              <Search size={16} />
              <input
                type="search"
                aria-label="Filter rankings"
                value={filter}
                maxLength={80}
                placeholder="Find a route"
                onChange={(e) => change({ filter: e.target.value }, true)}
              />
            </div>
            <Export onClick={exportRanks} />
          </div>
          <div className="table-wrap">
            <table className="ranking-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Route</th>
                  <th className="hide-md">Borough</th>
                  <th className="hide-md">Service</th>
                  <th aria-sort={order === 'desc' ? 'descending' : 'ascending'}>
                    <button onClick={() => change({ order: order === 'desc' ? 'asc' : 'desc' })}>
                      {label}
                      {order === 'desc' ? <ArrowDown size={15} /> : <ArrowUp size={15} />}
                    </button>
                  </th>
                  <th>
                    <span className="sr">Compare</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {visible.slice(0, limit).map(({ route: r, value, rank }) => (
                  <tr key={r.id}>
                    <td>{rank}</td>
                    <td>
                      <button
                        className="rank-route"
                        onClick={() =>
                          change({
                            ...openRoute(r.id),
                            hour,
                            tab: findMetric(metric) ? 'overview' : 'service',
                            metric,
                            day,
                            band,
                          })
                        }
                      >
                        <RouteChip small label={r.label} />
                        <span>{r.title}</span>
                      </button>
                    </td>
                    <td className="hide-md">{r.borough}</td>
                    <td className="hide-md">{kindLabel(r.kind)}</td>
                    <td>
                      <div className="bar-cell">
                        <i style={{ width: (max > 0 ? Math.max(0, (100 * value) / max) : 0) + '%' }} />
                        <b>{metricValue(metric, value)}</b>
                      </div>
                    </td>
                    <td>
                      <IconButton
                        label={'Compare ' + r.label}
                        onClick={() =>
                          change({
                            view: 'compare',
                            compare: r.id === route.id ? [r.id] : [route.id, r.id],
                            day,
                            band: 'all',
                          })
                        }
                      >
                        <Plus size={17} />
                      </IconButton>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!visible.length && (
            <div className="empty">
              No matching observations. Try another route, service type or time period.
            </div>
          )}
          {limit < visible.length && (
            <button className="btn more" onClick={() => show((n) => n + 75)}>
              Show more routes
            </button>
          )}
        </>
      )}
    </main>
  )
}

export function Compare() {
  const { page, index, change, search } = useApp()
  const { meta } = index
  const table = useData<RankingData>('rank')
  const mode = page.chart === 'month' ? 'month' : 'hour'
  const setMode = (v: string) => change({ chart: v === 'month' ? 'month' : 'hour' })
  const selected = page.compare.map((id) => index.routes.find((r) => r.id === id)!)
  const { day, from, to } = page
  const data = table.data
  if (!data) return <Loading {...table} />
  const rows = selected.map((r, i) => ({
    r,
    s: summarize(meta, r, data[r.id], page, day),
    color: swatches[i],
  }))
  const fare = rows.filter(({ r }) => r.fare)
  const series = fare.map(({ r, s, color }) => ({
    name: r.label,
    values:
      mode === 'hour'
        ? s.hourly
        : meta.months
            .map((_, i) => summarize(meta, r, data[r.id], { from: i, to: i }, day).daily)
            .slice(from, to + 1),
    color,
  }))
  const labels = mode === 'hour' ? hourLabels : meta.months.slice(from, to + 1).map((m) => dateLabel(m))
  const ticks =
    mode === 'hour'
      ? hourTicks
      : labels
          .map((v, i): [number, string] => [i, v.slice(0, 3)])
          .filter(([i]) => labels.length < 10 || i % 2 === 0)
  const metrics = (Object.keys(metricLabels) as Metric[]).filter((k) => day === 'all' || !journey(k))
  function csv() {
    downloadCsv('compare-' + page.compare.join('-'), [
      [
        'route',
        'fare_group',
        'start',
        'end',
        'day_type',
        'busiest_hour',
        'daily_boardings',
        'speed_mph',
        'wait_share',
        'delivery_share',
        'transfer_share',
        'journey_share',
        'extra_wait_min',
        'extra_ride_min',
        ...Array.from({ length: 24 }, (_, i) => 'avg_hour_' + i),
      ],
      ...rows.map(({ r, s }) => [
        r.id,
        r.fare,
        meta.months[from],
        meta.months[to],
        day,
        s.peak < 0 ? '' : s.peak,
        s.daily,
        s.speed,
        s.wait,
        s.delivery,
        s.transfer,
        s.journey,
        s.extraWait,
        s.extraRide,
        ...s.hourly,
      ]),
    ])
  }
  return (
    <main className="report compare">
      <div className="report-title">
        <div>
          <h1>Compare routes</h1>
          <p>See how demand and service differ across up to three bus routes.</p>
        </div>
        <div className="toolbar">
          <Select
            label="Compare days"
            options={dayLabels}
            value={day}
            onChange={(v) => change({ day: v as Day })}
          />
          <PeriodButton />
        </div>
      </div>
      <div className="compare-choices">
        {rows.map(({ r, color }, i) => (
          <div key={r.id} className="choice">
            <button
              className="choice-main"
              title="Change route"
              onClick={() => search({ kind: 'compare', slot: i })}
            >
              <RouteChip label={r.label} small color={color === '#e57924' ? '#b64b09' : color} />
              <span>{r.title}</span>
            </button>
            {rows.length > 1 && (
              <IconButton
                label={'Remove ' + r.label}
                onClick={() => change({ compare: page.compare.filter((id) => id !== r.id) })}
              >
                <X size={17} />
              </IconButton>
            )}
          </div>
        ))}
        {rows.length < 3 && (
          <button className="add-choice" onClick={() => search({ kind: 'compare' })}>
            <Plus size={18} />
            Add a route
          </button>
        )}
      </div>
      {rows.some(({ r }) => r.fare !== r.id) && (
        <p className="notice">
          Q52 and Q53 share fare data. The fare-free Q70 has no comparable fare count. Service metrics
          are route-specific.
        </p>
      )}
      {series.length > 0 && (
        <section className="compare-chart">
          <div className="row">
            <h2>{mode === 'hour' ? 'Average hourly boardings' : 'Average daily boardings'}</h2>
            <Select
              label="Compare breakdown"
              options={{ hour: 'By hour', month: 'By month' }}
              value={mode}
              onChange={setMode}
            />
          </div>
          <Legend lines={series} />
          <Trend height={266} lines={series} labels={labels} ticks={ticks} />
        </section>
      )}
      <div className="row compare-title">
        <h2>Side by side</h2>
        <Export onClick={csv} />
      </div>
      <div className="table-wrap">
        <table className="compare-table">
          <thead>
            <tr>
              <th>{dayLabels[day]}</th>
              {rows.map(({ r, color }) => (
                <th key={r.id}>
                  <button onClick={() => change(openRoute(r.id))}>
                    <span style={{ color: color === '#e57924' ? '#ab4806' : color }}>{r.label}</span>
                    <ArrowUpRight size={14} />
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Busiest hour</td>
              {rows.map(({ r, s }) => (
                <td key={r.id}>{clock(s.peak)}</td>
              ))}
            </tr>
            {metrics.map((k) => (
              <tr key={k}>
                <td title={rankNotes[k]}>{metricLabels[k]}</td>
                {rows.map(({ r, s }) => (
                  <td key={r.id}>{metricValue(k, s[k])}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="row compare-last">
        <p className="minor">{rangeLabel(meta, page)} · A dash means no comparable observations.</p>
        <button
          className="link-btn"
          onClick={() => change({ view: 'rankings', day, band: 'all', hour: -1 })}
        >
          All rankings <ArrowRight size={16} />
        </button>
      </div>
    </main>
  )
}
