import { useMemo } from 'react'
import {
  ArrowUpRight,
  CalendarDays,
  Clock3,
  Gauge,
  UsersRound,
  Lightbulb,
  RotateCcw,
} from 'lucide-react'
import { calendar, dayValues, detail, isoDay, peak, summarize } from './analytics'
import { clock, dateLabel, daysLong, format, fromISO, metricValue, swatches } from './model'
import type { ChartType, HistoryData, Metric } from './model'
import { downloadCsv, Export, Select, Segments } from './controls'
import { useApp } from './context'
import { Heatmap, hourLabels, hourTicks, Legend, Trend } from './Chart'
import type { Line } from './Chart'

export function FareNote() {
  const { route } = useApp()
  if (route.fare === route.id) return null
  return (
    <p className="notice">
      {route.fare === null
        ? 'Q70-SBS is fare-free. Its fare records cannot measure demand. Use stop estimates to explore where people board.'
        : 'The MTA reports Q52-SBS and Q53-SBS together. Boarding and transfer figures cover both routes.'}
    </p>
  )
}

function PeakText({ wk, we }: { wk: number; we: number }) {
  if (wk < 0 || we < 0)
    return <>There are no recorded boardings on {wk < 0 ? 'weekdays' : 'weekends'} in this period.</>
  if (wk === we)
    return (
      <>
        Boardings peak at <b>{clock(wk)}</b> on weekdays and weekends.
      </>
    )
  return (
    <>
      Ridership peaks at <b>{clock(wk)}</b> on weekdays and <b>{clock(we)}</b> on weekends.
    </>
  )
}

export function Overview({ history }: { history: HistoryData }) {
  const {
    index: { meta },
    route,
    page,
    change,
  } = useApp()
  const { from, to, date, chart, hour } = page
  const { months } = history
  const all = summarize(meta, route, months, page)
  const wk = summarize(meta, route, months, page, 'weekday')
  const we = summarize(meta, route, months, page, 'weekend')
  const data = useMemo(() => detail(meta, history, { from, to }), [meta, history, from, to])
  const { first, end } = calendar(meta, page)
  const hasFare = !!route.fare
  const chartDay = page.day
  function csv() {
    const rows: (string | number)[][] = [
      ['fare_group', 'date', 'day', 'hour_start_local', 'boardings', 'transfers_included'],
    ]
    for (let d = first; d < end; d++) {
      const iso = isoDay(meta, d),
        weekday = (fromISO(iso).getUTCDay() + 6) % 7
      for (let i = 0; i < 24; i++)
        rows.push([
          route.fare!,
          iso,
          daysLong[weekday],
          i,
          history.rides[d * 24 + i],
          history.transfers[d * 24 + i],
        ])
    }
    downloadCsv(route.fare + '-hourly-' + meta.months[from] + '-' + meta.months[to], rows)
  }
  const byMonth = months.map((_, i) => summarize(meta, route, months, { from: i, to: i }, chartDay))
  const monthly = byMonth.slice(from, to + 1)
  const chartOptions: [string, string][] = [
    ['hour', 'By hour'],
    ['day', 'By day'],
    ...(from !== to ? [['month', 'By month'] as [string, string]] : []),
  ]
  const type = from === to && chart === 'month' ? 'hour' : chart
  const lines: Line[] =
    type === 'hour'
      ? [
          { name: 'Weekday', color: swatches[0], values: wk.hourly },
          { name: 'Weekend', color: swatches[1], values: we.hourly },
        ]
      : [
          {
            name: 'Daily avg.',
            color: swatches[0],
            values: type === 'day' ? data.byDay : monthly.map((m) => m.daily),
          },
        ]
  const labels =
    type === 'hour'
      ? hourLabels
      : type === 'day'
        ? daysLong
        : meta.months.slice(from, to + 1).map((m) => dateLabel(m))
  const ticks: [number, string][] =
    type === 'hour'
      ? hourTicks
      : labels
          .map((s, i): [number, string] => [i, s.slice(0, 3)])
          .filter(([i]) => labels.length < 9 || i % 2 === 0)
  const best = data.daily.indexOf(Math.max(...data.daily))
  const chosenDate = date || isoDay(meta, first + Math.max(0, best))
  const points = dayValues(meta, history, chosenDate)
  const performance: Metric[] = ['wait', 'delivery', 'journey']
  return (
    <>
      <FareNote />
      <div className="metrics">
        <div>
          <span>
            <UsersRound />
            Daily boardings
          </span>
          <strong>{format(all.daily)}</strong>
        </div>
        <div>
          <span>
            <Clock3 />
            Busiest hour
          </span>
          <strong>
            {all.peak < 0 ? '—' : clock(all.peak).split(' ')[0]}
            {all.peak >= 0 && <small> {clock(all.peak).split(' ')[1]}</small>}
          </strong>
        </div>
        <div>
          <span>
            <Gauge />
            Avg. speed
          </span>
          <strong>
            {format(all.speed, 1)}
            {Number.isFinite(all.speed) && <small> mph</small>}
          </strong>
        </div>
      </div>
      {hasFare ? (
        <section className="section chart-section">
          <div className="row">
            <h2>Ridership</h2>
            <Select
              className="quiet"
              label="Chart breakdown"
              value={type}
              options={chartOptions}
              onChange={(v) => change({ chart: v as ChartType, hour: -1, day: 'all' })}
            />
          </div>
          <div className="chart-meta">
            <span>{type === 'hour' ? 'Average hourly boardings' : 'Average daily boardings'}</span>
            {type === 'hour' && <Legend lines={lines} />}
          </div>
          <Trend
            lines={lines}
            labels={labels}
            ticks={ticks}
            height={198}
            focus={type === 'hour' ? hour : -1}
            onSelect={type === 'hour' ? (i) => change({ hour: i }, true) : undefined}
          />
          <div className="insight">
            <Lightbulb size={18} />
            <span>
              {type === 'hour' ? (
                hour === -1 ? (
                  <PeakText wk={wk.peak} we={we.peak} />
                ) : (
                  <>
                    At <b>{clock(hour)}</b>, there are {format(wk.hourly[hour])} boardings on an average
                    weekday and {format(we.hourly[hour])} on an average weekend day.
                  </>
                )
              ) : type === 'day' ? (
                <>
                  <b>{daysLong[peak(data.byDay)]}s</b> have the most boardings, averaging{' '}
                  <b>{format(Math.max(...data.byDay))}</b> per day.
                </>
              ) : (
                <>
                  <b>{labels[peak(lines[0].values)]}</b> has the highest daily average in this period.
                </>
              )}
            </span>
          </div>
        </section>
      ) : (
        <button className="btn primary" onClick={() => change({ tab: 'stops', layer: 'boardings' })}>
          Explore stop estimates
        </button>
      )}
      {hasFare && (
        <section className="section">
          <h2>Weekly patterns</h2>
          <p className="minor">Average boardings by day and hour</p>
          <Heatmap cells={data.heat} />
        </section>
      )}
      <section className="section">
        <div className="row">
          <h2>Service performance</h2>
          <button className="link-btn" onClick={() => change({ tab: 'service' })}>
            Details <ArrowUpRight size={15} />
          </button>
        </div>
        <div className="summary-list">
          {performance.map((m) => (
            <div key={m}>
              <span>
                {
                  {
                    wait: 'Wait assessment',
                    delivery: 'Peak service delivered',
                    journey: 'Journeys within 5 min',
                  }[m as 'wait' | 'delivery' | 'journey']
                }
              </span>
              <i>
                <i style={{ width: Math.min(100, (all[m] || 0) * 100) + '%' }} />
              </i>
              <b>{metricValue(m, all[m])}</b>
            </div>
          ))}
        </div>
      </section>
      {hasFare && (
        <section className="section">
          <div className="row">
            <h2>Daily detail</h2>
            {date && (
              <button className="link-btn" onClick={() => change({ date: '' })}>
                <RotateCcw size={14} /> Busiest day
              </button>
            )}
          </div>
          <p className="minor">
            {date
              ? 'Choose a date to inspect its boarding pattern.'
              : 'Showing the busiest date in this period.'}
          </p>
          <div className="specific-day">
            <label className="date-field">
              <CalendarDays size={16} />
              <input
                type="date"
                aria-label="Inspect a date"
                value={chosenDate}
                min={isoDay(meta, first)}
                max={isoDay(meta, end - 1)}
                onChange={(e) => {
                  const v = e.target.value
                  if (v && e.target.validity.valid) change({ date: v }, true)
                }}
              />
            </label>
            <b>{format(points.reduce((a, b) => a + b, 0))} boardings</b>
          </div>
          <Trend
            lines={[{ name: 'Boardings', values: points, color: swatches[0] }]}
            labels={hourLabels}
            ticks={hourTicks}
            height={150}
            description="Boardings on selected date"
          />
          <div className="fact-row">
            <span>Boardings in the full selection</span>
            <b>{format(all.total)}</b>
          </div>
          <div className="fact-row">
            <span>Transfers included</span>
            <b>
              {format(all.xfers)} · {metricValue('transfer', all.transfer)}
            </b>
          </div>
          <Export label="Export hourly CSV" onClick={csv} />
        </section>
      )}
    </>
  )
}

const serviceInfo: [Metric, string, string][] = [
  [
    'speed',
    'Average speed',
    'Miles traveled divided by operating hours, including time spent at stops.',
  ],
  [
    'wait',
    'Wait assessment',
    'Gaps within the scheduled interval plus 3 minutes at peak times or 5 minutes off-peak.',
  ],
  [
    'delivery',
    'Service delivered',
    'Buses observed at the peak load point divided by scheduled buses. This can exceed 100%.',
  ],
  [
    'journey',
    'Journey performance',
    'Share of journeys completed within five minutes of the scheduled travel time.',
  ],
  ['extraWait', 'Extra wait', 'Average extra time at the stop versus the schedule.'],
  ['extraRide', 'Extra travel time', 'Average extra time spent on board versus the schedule.'],
]
export function Service({ history }: { history: HistoryData }) {
  const {
    index: { meta },
    route,
    page,
    change,
  } = useApp()
  const [from, to] = [page.from, page.to]
  const stats = summarize(meta, route, history.months, page, page.day, page.band)
  const rows = history.months
    .map((_, i) => summarize(meta, route, history.months, { from: i, to: i }, page.day, page.band))
    .slice(from, to + 1)
  const m = page.metric
  const setMetric = (metric: Metric) => change({ metric })
  const usable = serviceInfo.filter(
    ([v], i) => !((i >= 3 && page.day !== 'all') || (v === 'delivery' && page.band === 'offPeak')),
  )
  const metric = usable.some(([k]) => k === m) ? m : 'speed'
  const labels = meta.months.slice(from, to + 1).map((k) => dateLabel(k))
  const ticks = labels
    .map((k, i): [number, string] => [i, k.slice(0, 3)])
    .filter(([i]) => labels.length <= 8 || i % 2 === 0)
  const scale = (v: number) => (['delivery', 'wait', 'journey'].includes(metric) ? v * 100 : v)
  const ready = rows.every((s) => Number.isFinite(s[metric]))
  function csv() {
    downloadCsv(route.id + '-performance-' + page.day + '-' + page.band, [
      [
        'route',
        'month',
        'days',
        'band',
        'speed_mph',
        'wait_share',
        'delivered_share',
        'journey_share',
        'extra_wait_min',
        'extra_ride_min',
      ],
      ...rows.map((s, i) => [
        route.id,
        meta.months[from + i],
        page.day,
        page.band,
        s.speed,
        s.wait,
        s.delivery,
        s.journey,
        s.extraWait,
        s.extraRide,
      ]),
    ])
  }
  return (
    <section className="service-panel">
      <div className="row filters">
        <Segments
          label="Day type"
          value={page.day}
          options={[
            ['all', 'All days'],
            ['weekday', 'Weekday'],
            ['weekend', 'Weekend'],
          ]}
          onChange={(day) => change({ day })}
        />
        <Select
          label="Service hours"
          options={{ all: 'All hours', peak: 'Peak', offPeak: 'Off-peak' }}
          value={page.band}
          onChange={(v) => change({ band: v as typeof page.band })}
        />
      </div>
      <p className="minor">
        MTA peak hours are 7–9 AM and 4–7 PM. Journey estimates cover all days together. Delivery is
        measured at peak times only.
      </p>
      <div className="section">
        <div className="row">
          <h2>Monthly trend</h2>
          <Select
            label="Service metric"
            value={metric}
            options={usable.map(([k, t]) => [k, t] as [string, string])}
            onChange={(v) => setMetric(v as Metric)}
          />
        </div>
        <p className="minor">
          {
            {
              speed: 'Miles per hour',
              wait: 'Percent of intervals',
              delivery: 'Percent of scheduled service',
              journey: 'Percent of journeys',
              extraRide: 'Minutes',
              extraWait: 'Minutes',
              daily: '',
              transfer: '',
            }[metric]
          }
        </p>
        {ready ? (
          <Trend
            description="Monthly service trends"
            height={170}
            labels={labels}
            ticks={ticks}
            lines={[{ values: rows.map((r) => scale(r[metric])), name: 'Monthly', color: swatches[0] }]}
            formatValue={(v) => format(v, 1)}
          />
        ) : (
          <div className="month-list">
            {rows.map((s, i) => (
              <div className="fact-row" key={i}>
                {labels[i]}
                <b>{metricValue(metric, s[metric])}</b>
              </div>
            ))}
          </div>
        )}
      </div>
      {usable.map(([k, title, body]) => {
        const available =
          k === 'speed'
            ? stats.speedMonths
            : k === 'wait'
              ? stats.waitMonths
              : k === 'delivery'
                ? stats.deliveryMonths
                : stats.reported
        return (
          <div key={k} className="service-detail">
            <div className="row">
              <h3>{title}</h3>
              <strong>{metricValue(k, stats[k])}</strong>
            </div>
            <p>{body}</p>
            {available < to - from + 1 && (
              <small>
                {available
                  ? available + ' of ' + (to - from + 1) + ' months reported.'
                  : 'No service observations for this selection.'}
              </small>
            )}
          </div>
        )
      })}
      <Export onClick={csv} label="Export performance CSV" />
    </section>
  )
}
