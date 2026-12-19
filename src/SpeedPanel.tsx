import { useState } from 'react'
import { ArrowDownUp, ArrowRight, MapPin } from 'lucide-react'
import { useApp } from './context'
import { bandLabels, format, stopLabel } from './model'
import type { ServiceBand } from './model'
import { downloadCsv, Export, Segments, Select } from './controls'
import type { Segment } from './segments'
import { speedColor } from './segments'
import type { Selection } from './Stops'
import { DirectionPicker } from './Stops'

export function PerformanceModes() {
  const { page, change } = useApp()
  return (
    <div className="performance-modes">
      <Segments
        label="Performance view"
        value={page.layer === 'speeds' ? 'speeds' : 'route'}
        options={[
          ['route', 'Route metrics'],
          ['speeds', 'Segment speeds'],
        ]}
        onChange={(v) => change({ layer: v === 'speeds' ? 'speeds' : 'route', segment: '', stop: 0 })}
      />
    </div>
  )
}

export function SpeedPanel({ selection, segments }: { selection: Selection; segments: Segment[] }) {
  const { route, page, index, change } = useApp()
  const [sorted, sort] = useState(true)
  const list = sorted ? [...segments].sort((a, b) => a.speed - b.speed) : segments
  const n = segments.reduce((t, s) => t + s.finish - s.start, 0)
  const count = selection.pattern.order.length - 1
  const months = page.to - page.from + 1
  function csv() {
    downloadCsv(route.id + '-segment-speeds', [
      [
        'route',
        'start_month',
        'end_month',
        'day',
        'period',
        'direction',
        'pattern',
        'from_id',
        'to_id',
        'from',
        'to',
        'speed_mph',
        'minutes',
        'miles',
        'observed_trips',
        'reported_months',
      ],
      ...list.map((s) => [
        route.id,
        index.meta.months[page.from],
        index.meta.months[page.to],
        page.day,
        page.band,
        selection.dir.id,
        selection.path,
        s.a,
        s.b,
        s.name,
        s.next,
        s.speed,
        s.minutes,
        s.miles,
        s.trips,
        s.months,
      ]),
    ])
  }
  return (
    <div className="speed-panel">
      <DirectionPicker selection={selection} />
      <div className="row filters">
        <Segments
          label="Segment days"
          value={page.day}
          options={[
            ['all', 'All days'],
            ['weekday', 'Weekday'],
            ['weekend', 'Weekend'],
          ]}
          onChange={(day) => change({ day, segment: '' })}
        />
        <Select
          label="Segment hours"
          options={bandLabels}
          value={page.band}
          onChange={(v) => change({ band: v as ServiceBand, segment: '' })}
        />
      </div>
      <div className="row">
        <h2>Between major stops</h2>
        <button className="link-btn" onClick={() => sort(!sorted)}>
          <ArrowDownUp size={15} />
          {sorted ? 'Slowest first' : 'Route order'}
        </button>
      </div>
      <p className="minor">
        GPS speeds include time stopped. {n} of {count} stop-to-stop links match this path. Gray
        stretches lack a matching observation.
      </p>
      {!list.length && (
        <p className="notice">
          No matching segments for this selection. Try all days, another direction or the main pattern.
        </p>
      )}
      {list.map((s) => (
        <button
          key={s.key}
          className="segment-row"
          aria-pressed={s.key === page.segment}
          onClick={() => {
            change({ segment: page.segment === s.key ? '' : s.key })
            if (window.innerWidth <= 830)
              document.querySelector('.map-zone')?.scrollIntoView({ block: 'center' })
          }}
        >
          <i style={{ background: speedColor(s.speed) }} />
          <span>
            <b>
              {stopLabel(s.name)} <ArrowRight size={13} /> {stopLabel(s.next)}
            </b>
            <small>
              {format(s.miles, 2)} mi · {format(s.minutes, 1)} min · {format(s.trips)} trips
              {months > s.months ? ' · ' + s.months + ' of ' + months + ' mo' : ''}
            </small>
          </span>
          <strong>{format(s.speed, 1)} mph</strong>
        </button>
      ))}
      {list.length > 0 && <Export label="Export segment speeds" onClick={csv} />}
    </div>
  )
}
export function SegmentCard({ segment: s }: { segment: Segment }) {
  const { change } = useApp()
  return (
    <div className="segment-card float">
      <div>
        <MapPin size={15} />
        <b>{format(s.speed, 1)} mph</b>
        <span>{format(s.minutes, 1)} min</span>
        <button className="link-btn" onClick={() => change({ segment: '' })}>
          Full route
        </button>
      </div>
      <p>
        {stopLabel(s.name)} → {stopLabel(s.next)}
      </p>
    </div>
  )
}
