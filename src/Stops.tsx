import { useEffect, useRef, useState } from 'react'
import {
  ArrowDownUp,
  ArrowRight,
  ArrowRightLeft,
  ChevronRight,
  Clock,
  MapPin,
  Search,
  X,
} from 'lucide-react'
import { departures, medianGap, stopEstimate } from './analytics'
import { downloadCsv, Export, IconButton, Loading, RouteChip, Segments, Select } from './controls'
import { useApp } from './context'
import { useData } from './data'
import { clock, dateLabel, format, stopLabel, timeText } from './model'
import type { Counts, Direction, Geography, Page, Pattern, StationIndex, Timetable } from './model'
import { openRoute } from './state'

export type Selection = { geo: Geography; dir: Direction; pattern: Pattern; path: number; stop: number }
export function getSelection(geo: Geography, page: Page): Selection {
  const defaultDir = geo.directions.find((d) => d.id === page.dir) ?? geo.directions[0]
  const ordered = [defaultDir, ...geo.directions.filter((d) => d !== defaultDir)]
  const dir =
    (page.stop && ordered.find((d) => d.paths.some((p) => p.order.includes(page.stop)))) || defaultDir
  const paths = dir.paths
  const specified = paths[page.path] ?? paths[0]
  const pattern =
    page.stop && !specified.order.includes(page.stop)
      ? (paths.find((p) => p.order.includes(page.stop)) ?? specified)
      : specified
  const stop = pattern.order.includes(page.stop) ? page.stop : 0
  return { geo, dir, pattern, stop, path: paths.indexOf(pattern) }
}

export function DirectionPicker({ selection }: { selection: Selection }) {
  const { change } = useApp()
  const { geo, dir, pattern, path } = selection
  const other = geo.directions.find((d) => d.id !== dir.id)
  return (
    <div className="direction-picker">
      <div className="row">
        <span className="minor">Direction</span>
        {other && (
          <button
            className="link-btn"
            onClick={() => change({ dir: other.id, path: 0, stop: 0, segment: '' })}
          >
            <ArrowRightLeft size={16} />
            Reverse
          </button>
        )}
      </div>
      <div className="route-ends">
        <div>
          <span className="end-dot" />
          {stopLabel(geo.stops[pattern.order[0]][0])}
        </div>
        <div>
          <span className="end-dot filled" />
          {stopLabel(geo.stops[pattern.order.at(-1)!][0])}
        </div>
      </div>
      {dir.paths.length > 1 && (
        <Select
          className="wide"
          label="Trip pattern"
          options={dir.paths.map(
            (p, i) =>
              [
                String(i),
                (i === 0 ? 'Main pattern' : 'Variant ' + i) +
                  ' · ' +
                  p.order.length +
                  ' stops · ' +
                  p.headsign,
              ] as [string, string],
          )}
          value={path}
          onChange={(v) => change({ dir: dir.id, path: +v, stop: 0, segment: '' })}
        />
      )}
    </div>
  )
}

export function Stops({ selection, counts }: { selection: Selection; counts?: Counts }) {
  const {
    route,
    page,
    change,
    index: { meta },
  } = useApp()
  const { geo, dir, pattern, stop } = selection
  const [query, setQuery] = useState('')
  const [sorted, sort] = useState(false)
  const list = pattern.order.map((sid, i) => ({
    sid,
    n: i + 1,
    name: stopLabel(geo.stops[sid][0]),
    ...stopEstimate(counts, dir.id, sid, page),
  }))
  const filtered = list.filter((r) =>
    (r.name + ' ' + r.sid).toLowerCase().includes(query.toLowerCase().trim()),
  )
  if (sorted)
    filtered.sort(
      (a, b) => (Number.isFinite(b.total) ? b.total : -1) - (Number.isFinite(a.total) ? a.total : -1),
    )
  const max = Math.max(...list.map((r) => r.total || 0))
  const current = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!stop) return
    if (!filtered.some((row) => row.sid === stop)) setQuery('')
    if (window.innerWidth > 830) current.current?.scrollIntoView({ block: 'nearest' })
    else if (document.querySelector('.map-zone')!.getBoundingClientRect().bottom < 140)
      document.querySelector('.map-zone')?.scrollIntoView({ block: 'center' })
  }, [stop])
  const csv = () =>
    downloadCsv(
      route.id + '-stops-' + dir.id + '-' + meta.months[page.from] + '-' + meta.months[page.to],
      [
        [
          'route',
          'direction',
          'pattern',
          'sequence',
          'stop_id',
          'stop',
          'latitude',
          'longitude',
          'estimate_group',
          'start_month',
          'end_month',
          'estimated_boardings',
          'months_reported',
          'valid_sample_share',
        ],
        ...filtered.map((s) => [
          route.id,
          dir.id,
          selection.path,
          s.n,
          s.sid,
          s.name,
          geo.stops[s.sid][2],
          geo.stops[s.sid][1],
          route.fare === 'Q52-Q53' ? route.fare : route.id,
          meta.months[page.from],
          meta.months[page.to],
          s.total,
          s.months,
          s.coverage,
        ]),
      ],
    )
  return (
    <>
      <DirectionPicker selection={selection} />
      <div className="section">
        <div className="row">
          <h2>
            Stops <span className="subcount">{list.length}</span>
          </h2>
          <button className="link-btn" onClick={() => sort(!sorted)}>
            <ArrowDownUp size={15} />
            {sorted ? 'Most boardings' : 'Route order'}
          </button>
        </div>
        <p className="minor">
          {route.fare === 'Q52-Q53' ? 'Q52 and Q53 combined. ' : ''}Estimated boardings for this
          direction during the selected months. Passenger counters use a different method from fare
          records.
        </p>
        <div className="small-search">
          <Search size={17} />
          <input
            aria-label="Filter stops"
            value={query}
            placeholder="Find a stop on this path"
            onChange={(e) => setQuery(e.target.value)}
          />
          {query && (
            <IconButton label="Clear stops filter" onClick={() => setQuery('')}>
              <X size={16} />
            </IconButton>
          )}
        </div>
        {filtered.length === 0 && (
          <p className="empty">No stops match on this path. Try a cross street or reverse direction.</p>
        )}
        <div className="stop-list">
          {filtered.map((s) => (
            <div key={s.n} className={stop === s.sid ? 'selected-stop' : ''}>
              <button
                ref={stop === s.sid ? current : null}
                aria-pressed={stop === s.sid}
                className="stop-row"
                onClick={() =>
                  change({ stop: s.sid === stop ? 0 : s.sid, dir: dir.id, path: selection.path })
                }
              >
                <span className="stop-number">{s.n}</span>
                <span className="stop-name">
                  {s.name}
                  <i>
                    <i style={{ width: ((s.total || 0) / (max || 1)) * 100 + '%' }} />
                  </i>
                </span>
                <b>{format(s.total)}</b>
                <ChevronRight size={16} />
              </button>
              {stop === s.sid && (
                <div className="stop-actions">
                  <p>
                    Stop {s.sid} · {s.months} of {page.to - page.from + 1} months reported
                  </p>
                  <button className="link-btn" onClick={() => change({ tab: 'schedule' })}>
                    See departures <ArrowRight size={16} />
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
        <Export label="Export stop estimates" onClick={csv} />
      </div>
    </>
  )
}
export function Schedule({ selection }: { selection: Selection }) {
  const {
    route,
    page,
    change,
    index: { meta },
  } = useApp()
  const { geo, dir, pattern, stop, path } = selection
  const result = useData<Timetable>('times/' + route.id)
  const timetable = result.data
  const sid = stop || pattern.order[0]
  const sample = page.sample
  const times = departures(timetable?.[dir.id]?.[sid]?.[sample])
  const buckets = [...new Set(times.map((v) => Math.floor(v / 60)))]
  const median = medianGap(times)
  const csv = () =>
    downloadCsv(route.id + '-departures-' + sid + '-' + meta.dates[sample], [
      [
        'route',
        'direction',
        'service_day',
        'stop_id',
        'stop',
        'scheduled_minute_after_midnight',
        'time_local',
      ],
      ...times.map((t) => [
        route.id,
        dir.id,
        meta.dates[sample],
        sid,
        geo.stops[sid][0],
        t,
        timeText(t),
      ]),
    ])
  return (
    <>
      <DirectionPicker selection={selection} />
      <div className="section schedule">
        <div className="row">
          <h2>Scheduled departures</h2>
          <Clock size={18} />
        </div>
        <p className="minor">Sample service dates · New York time</p>
        <Segments
          label="Reference service date"
          value={String(sample)}
          options={meta.dates.map((v, i) => [
            String(i),
            ['Tue', 'Sat', 'Sun'][i] + ' ' + dateLabel(v, false),
          ])}
          onChange={(s) => change({ sample: +s })}
        />
        <Select
          label="Departure stop"
          className="wide"
          value={sid}
          options={[...new Set(pattern.order)].map(
            (k) => [String(k), stopLabel(geo.stops[k][0])] as [string, string],
          )}
          icon={<MapPin size={17} />}
          onChange={(v) => change({ stop: +v, dir: dir.id, path })}
        />
        {!timetable ? (
          <Loading {...result} />
        ) : times.length ? (
          <>
            <div className="schedule-metrics">
              <div>
                <small>Departures</small>
                <b>{times.length}</b>
              </div>
              <div>
                <small>First</small>
                <b>{timeText(times[0])}</b>
              </div>
              <div>
                <small>Last</small>
                <b>{timeText(times.at(-1)!)}</b>
              </div>
            </div>
            {Number.isFinite(median) && (
              <p className="minor">
                Median scheduled gap of <b>{format(median, Number.isInteger(median) ? 0 : 1)} min</b>{' '}
                between departures.
              </p>
            )}
            <div className="departures">
              {buckets.map((h) => (
                <div key={h}>
                  <b>
                    {clock(h)}
                    {h >= 24 ? ' +1' : ''}
                  </b>
                  <span>
                    {times
                      .filter((t) => Math.floor(t / 60) === h)
                      .map((t, i) => (
                        <span title={timeText(t)} key={i}>
                          {String(t % 60).padStart(2, '0')}
                        </span>
                      ))}
                  </span>
                </div>
              ))}
            </div>
            <Export label="Export scheduled times" onClick={csv} />
          </>
        ) : (
          <p className="notice">
            {dir.trips[sample] === 0
              ? 'No trips in this direction on this sample date. Try another day.'
              : 'No scheduled pickups at this stop. Try another stop, date or direction.'}
          </p>
        )}
        <p className="minor">
          All trips picking up here in this direction on {dateLabel(meta.dates[sample])}, including
          shorter trips. Minutes are shown within each hour. +1 means after midnight on the next date.
        </p>
      </div>
    </>
  )
}

export function StopCard({ selection, counts }: { selection: Selection; counts?: Counts }) {
  const { page, route, change, index } = useApp()
  const { stop, dir, geo, pattern } = selection
  const stations = useData<StationIndex>('stations').data
  const { total, months } = stopEstimate(counts, dir.id, stop, page)
  const links = stations?.[stop]?.[1].filter((id) => id !== route.id) ?? []
  return (
    <div className="stop-card">
      <div className="row">
        <span className="minor">
          Stop {pattern.order.indexOf(stop) + 1} of {pattern.order.length} · ID {stop}
        </span>
        <IconButton label="Close stop" onClick={() => change({ stop: 0 })}>
          <X size={17} />
        </IconButton>
      </div>
      <h3>{stopLabel(geo.stops[stop][0])}</h3>
      <p>
        {Number.isFinite(total) ? (
          <>
            <b>{format(total)}</b> est. boardings · {months} mo
            {route.fare === 'Q52-Q53' ? ' · Q52 + Q53' : ''}
          </>
        ) : (
          'No estimates for these months'
        )}
      </p>
      {links.length > 0 && (
        <div className="connections">
          {links.map((id) => (
            <button
              aria-label={'Explore ' + id + ' at this stop'}
              key={id}
              onClick={() => change({ ...openRoute(id), stop, tab: 'stops' })}
            >
              <RouteChip label={index.routes.find((r) => r.id === id)!.label} small />
            </button>
          ))}
        </div>
      )}
      <button
        className="link-btn"
        onClick={() => {
          change({ tab: 'schedule', stop })
          document.querySelector('#analysis')?.scrollIntoView({ block: 'start' })
        }}
      >
        View timetable <ArrowRight size={15} />
      </button>
    </div>
  )
}
