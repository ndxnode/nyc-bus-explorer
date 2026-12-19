import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useApp } from './context'
import { useData } from './data'
import type { Network, Point } from './model'
import { format, stopLabel } from './model'
import type { Selection } from './Stops'
import { speedColor } from './segments'
import type { Segment } from './segments'

type Place = {
  geometry: { coordinates: Point }
  properties: { name: string; park: boolean; rank: number }
}
const blue = '#2155ee'
const byBorough: Record<string, string> = {
  Manhattan: '#3966c9',
  Brooklyn: '#e2692a',
  Queens: '#008468',
  Bronx: '#ba4e8a',
  'Staten Island': '#b27513',
}
const project = ([lng, lat]: Point): Point => [(lng + 74) * 758, -(lat - 40.7) * 1000]
const points = (path: Point[]) => path.map(project).join(' ')

type Props = {
  selection: Selection
  focusStop: (sid: number) => void
  level: number
  goRoute: (id: string) => void
  values: number[]
  segments: Segment[]
}

// All layers, including the simplified coastline and the reference routes,
// are served from the same origin. No GPU or third-party tiles are required.
export default function LocalMap({ selection, focusStop, level, goRoute, values, segments }: Props) {
  const { page, index, route, change } = useApp()
  const svg = useRef<SVGSVGElement>(null)
  const [land, setLand] = useState<Point[][][]>([])
  const [names, setNames] = useState<Place[]>([])
  const [pan, offset] = useState<Point>([0, 0])
  const [size, resize] = useState<[number, number]>([600, 600])
  const drag = useRef<Point | null>(null)
  const moved = useRef(false)
  const network = useData<Network>('network').data
  const parks = useData<Point[][]>('greens').data
  const { pattern, geo, stop } = selection
  const { layer, mapArea } = page
  const whole = layer === 'network'
  const focused = segments.find((s) => s.key === page.segment)
  useEffect(() => {
    const ac = new AbortController()
    const geo = (name: string) =>
      fetch('./data/' + name + '.geojson', { signal: ac.signal }).then((r) => r.json())
    geo('land')
      .then((j) => setLand(j.coordinates))
      .catch(() => {})
    geo('areas')
      .then((j) =>
        setNames(j.features.sort((a: Place, b: Place) => a.properties.rank - b.properties.rank)),
      )
      .catch(() => {})
    return () => ac.abort()
  }, [])
  useLayoutEffect(() => {
    const host = svg.current!
    const observer = new ResizeObserver(() => resize([host.clientWidth, host.clientHeight]))
    observer.observe(host)
    return () => observer.disconnect()
  }, [])
  useEffect(() => offset([0, 0]), [pattern, layer, level, focused, stop])
  const point = (sid: number): Point => project([geo.stops[sid][1], geo.stops[sid][2]])
  const line = pattern.line.map(project)
  const bounds = whole
    ? [project([-74.26, 40.49]), project([-73.695, 40.918])]
    : focused
      ? focused.line.map(project)
      : line
  const xs = bounds.map((p) => p[0]),
    ys = bounds.map((p) => p[1])
  const xmin = Math.min(...xs),
    xmax = Math.max(...xs),
    ymin = Math.min(...ys),
    ymax = Math.max(...ys)
  const [w, h] = size,
    mini = h < 480
  const [cx, cy] = stop ? point(stop) : [(xmin + xmax) / 2, (ymin + ymax) / 2]
  const padding = mini ? (layer === 'route' || whole ? 145 : 182) : 240
  const scale =
    level *
    (stop
      ? Math.min(h, w) / 6
      : Math.max(
          0.5,
          Math.min((w - 110) / Math.max(1, xmax - xmin), (h - padding) / Math.max(1, ymax - ymin)),
        ))
  const left = w / 2 + pan[0] - cx * scale,
    top = h / 2 + pan[1] - cy * scale - (stop || focused ? 48 : layer === 'route' ? 8 : 27)
  const max = Math.max(0, ...values.filter(Number.isFinite))
  const area = useMemo(() => new Map(index.routes.map((r) => [r.id, r.borough])), [index])
  const contextLines = useMemo(
    () =>
      Object.entries(network ?? {}).flatMap(([id, paths]) => {
        const group = area.get(id) ?? ''
        if (whole && mapArea && group !== mapArea) return []
        return paths.slice(0, whole ? 2 : 1).map((p, i) => (
          <polyline
            key={id + '-' + i}
            points={points(p)}
            stroke={whole ? byBorough[group] : '#fff'}
            strokeWidth={whole ? 1.85 : 1.4}
            strokeOpacity={whole ? 0.86 : 0.88}
            fill="none"
            vectorEffect="non-scaling-stroke"
            pointerEvents={whole ? 'stroke' : 'none'}
            onClick={() => {
              if (whole && !moved.current) goRoute(id)
            }}
          >
            {whole && <title>{id}</title>}
          </polyline>
        ))
      }),
    [network, whole, mapArea, area, goRoute],
  )
  const labels: { x: number; y: number; name: string; park: boolean }[] = []
  if (!whole || level > 1.5)
    for (const f of names) {
      const [a, b] = project(f.geometry.coordinates)
      const x = a * scale + left,
        y = b * scale + top
      if (x < 25 || y < 24 || x > w - 25 || y > h - 30) continue
      if (labels.some((l) => Math.abs(l.x - x) < 118 && Math.abs(l.y - y) < 36)) continue
      labels.push({ x, y, name: f.properties.name, park: f.properties.park })
    }
  const endpoints = [pattern.order[0], pattern.order.at(-1)!]
  return (
    <svg
      className="simple-map"
      ref={svg}
      role="group"
      aria-label="Local route diagram"
      onPointerDown={(e) => {
        drag.current = [e.clientX - pan[0], e.clientY - pan[1]]
        moved.current = false
      }}
      onPointerMove={(e) => {
        if (!drag.current) return
        const next: Point = [e.clientX - drag.current[0], e.clientY - drag.current[1]]
        if (moved.current || Math.hypot(next[0] - pan[0], next[1] - pan[1]) > 5) {
          svg.current?.setPointerCapture(e.pointerId)
          moved.current = true
          offset(next)
        }
      }}
      onPointerUp={() => (drag.current = null)}
      onPointerCancel={() => (drag.current = null)}
    >
      <g transform={`translate(${left} ${top}) scale(${scale})`}>
        {land.map(([p], i) => (
          <polygon key={i} points={points(p)} fill="#eeede9" stroke="#fff" strokeWidth={1 / scale} />
        ))}
        {parks?.map((p, i) => (
          <polygon key={i} points={points(p)} fill="#c3e4cd" />
        ))}
        {contextLines}
      </g>
      {labels.map(({ x, y, name, park }, i) => (
        <text
          x={x}
          y={y}
          key={i}
          fill={park ? '#4d8055' : '#687787'}
          textAnchor="middle"
          style={{
            fontWeight: 650,
            letterSpacing: 0.45,
            fontSize: mini ? 9 : 11,
            paintOrder: 'stroke',
            stroke: '#ffffffbc',
            strokeWidth: 2.5,
            pointerEvents: 'none',
          }}
        >
          {name.toUpperCase()}
        </text>
      ))}
      {!whole && (
        <>
          <g transform={`translate(${left} ${top}) scale(${scale})`} strokeLinejoin="round" fill="none">
            <polyline points={line.join(' ')} stroke="#fff" strokeWidth={9 / scale} />
            <polyline
              points={line.join(' ')}
              stroke={layer === 'speeds' ? '#99a5b6' : blue}
              strokeWidth={5.4 / scale}
            />
            {layer === 'speeds' &&
              segments.map((s) => (
                <polyline
                  key={s.key}
                  points={points(s.line)}
                  stroke={focused && focused !== s ? '#acb9c9' : speedColor(s.speed)}
                  strokeWidth={7 / scale}
                  onClick={() => !moved.current && change({ segment: s.key })}
                >
                  <title>
                    {s.name} → {s.next} · {format(s.speed, 1)} mph
                  </title>
                </polyline>
              ))}
            {layer !== 'speeds' &&
              pattern.order.map((sid, i) => {
                const [x, y] = point(sid)
                const active = sid === stop,
                  volume = values[i],
                  count = layer === 'boardings'
                const radius = count
                  ? Math.sqrt((volume || 0) / (max || 1)) * 12 + 3
                  : pattern.order.length > 55
                    ? 3
                    : 4.1
                return (
                  <circle
                    key={i}
                    cx={x}
                    cy={y}
                    r={(active ? 7.2 : radius) / scale}
                    fill={
                      active
                        ? '#17213a'
                        : count
                          ? Number.isFinite(volume)
                            ? '#f28426'
                            : '#9baabc'
                          : '#fff'
                    }
                    stroke={count || active ? '#fff' : blue}
                    strokeWidth={2 / scale}
                    onClick={() => !moved.current && focusStop(sid)}
                  >
                    <title>
                      {stopLabel(geo.stops[sid][0])}
                      {count ? ' · ' + format(volume) : ''}
                    </title>
                  </circle>
                )
              })}
          </g>
          {!stop &&
            !focused &&
            endpoints.map((sid, i) => {
              const [x, y] = point(sid)
              if (
                i === 1 &&
                Math.hypot(x - point(endpoints[0])[0], y - point(endpoints[0])[1]) * scale < 50
              )
                return null
              const name = stopLabel(geo.stops[sid][0]).split(' / ')[0].replace(' Term', '').slice(0, 22)
              const tx = x * scale + left,
                ty = y * scale + top
              const dy = y > cy ? 18 : -18
              return (
                <g
                  key={i}
                  transform={`translate(${tx} ${ty})`}
                  onClick={() => !moved.current && focusStop(sid)}
                  style={{ cursor: 'pointer' }}
                >
                  <circle r={6} fill="white" stroke={blue} strokeWidth={3} />
                  <text
                    y={dy + 4}
                    x={tx > w * 0.72 ? -6 : tx < w * 0.28 ? 6 : 0}
                    fontSize={mini ? 10 : 12}
                    fontWeight={680}
                    textAnchor={tx > w * 0.72 ? 'end' : tx < w * 0.28 ? 'start' : 'middle'}
                    style={{
                      paintOrder: 'stroke',
                      stroke: '#fff',
                      strokeWidth: 5,
                      strokeLinejoin: 'round',
                    }}
                  >
                    {name}
                  </text>
                </g>
              )
            })}
        </>
      )}
      <title>{route.label} · NYC Bus Explorer</title>
    </svg>
  )
}
