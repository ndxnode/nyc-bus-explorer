import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeftRight,
  BusFront,
  ChartNoAxesColumn,
  Expand,
  Gauge,
  Focus,
  Minimize,
  Minus,
  Network as NetworkIcon,
  Plus,
  Route as RouteIcon,
} from 'lucide-react'
import type { GeoJSONSource, Map as MapGL, Marker as GLMarker } from 'maplibre-gl'
import type { FeatureCollection, LineString, Point as GeoPoint } from 'geojson'
import 'maplibre-gl/dist/maplibre-gl.css'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import { streetStyle } from './mapStyle'
import { useApp } from './context'
import { useData } from './data'
import type { Counts, Layer, Network, Point } from './model'
import { boroughs, format, stopLabel } from './model'
import { stopEstimate } from './analytics'
import { IconButton, Select } from './controls'
import { StopCard } from './Stops'
import type { Selection } from './Stops'
import type { Segment } from './segments'
import { speedColors, speedColor } from './segments'
import { SegmentCard } from './SpeedPanel'
import { openRoute } from './state'

type GL = typeof import('maplibre-gl')
type Canvas = { map: MapGL; gl: GL }
const blue = '#194ff0'
const empty = { type: 'FeatureCollection', features: [] } as FeatureCollection
const routeBounds = (s: Selection, gl: GL) =>
  s.pattern.line.reduce((b, p) => b.extend(p), new gl.LngLatBounds())
const motion = () => (window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 380)
function setUp(map: MapGL) {
  for (const id of ['network', 'active', 'stops', 'segments'])
    map.addSource(id, { type: 'geojson', data: empty })
  const layout = { 'line-cap': 'round', 'line-join': 'round' } as const
  map.addLayer({
    id: 'network-paths',
    type: 'line',
    source: 'network',
    layout,
    paint: {
      'line-color': [
        'match',
        ['get', 'area'],
        'Brooklyn',
        '#e2692a',
        'Manhattan',
        '#3966c9',
        'Bronx',
        '#ba4e8a',
        'Staten Island',
        '#b27513',
        '#008468',
      ],
      'line-width': ['interpolate', ['linear'], ['zoom'], 9, 1.2, 13, 2.75, 16, 4],
      'line-opacity': 0.65,
    },
  })
  map.addLayer({
    id: 'network-selected',
    type: 'line',
    source: 'network',
    layout,
    filter: ['==', ['get', 'id'], ''],
    paint: { 'line-width': 5, 'line-color': '#13274b' },
  })
  map.addLayer({
    id: 'route-shadow',
    type: 'line',
    source: 'active',
    layout,
    paint: {
      'line-color': '#334c9c',
      'line-width': 12,
      'line-opacity': 0.25,
      'line-blur': 5,
      'line-translate': [0, 1.5],
    },
  })
  map.addLayer({
    id: 'route-casing',
    type: 'line',
    source: 'active',
    layout,
    paint: { 'line-color': '#fff', 'line-width': 9.6 },
  })
  map.addLayer({
    id: 'route-path',
    type: 'line',
    source: 'active',
    layout,
    paint: { 'line-color': blue, 'line-width': 5.8 },
  })
  map.addLayer({
    id: 'segment-lines',
    type: 'line',
    source: 'segments',
    layout,
    paint: { 'line-color': ['get', 'color'], 'line-width': 6.4 },
  })
  map.addLayer({
    id: 'dots',
    type: 'circle',
    source: 'stops',
    paint: {
      'circle-radius': 4.4,
      'circle-color': '#ffffff',
      'circle-stroke-width': 2.35,
      'circle-stroke-color': blue,
    },
  })
  map.addLayer({
    id: 'chosen',
    type: 'circle',
    source: 'stops',
    filter: ['==', ['get', 'sid'], -1],
    paint: {
      'circle-radius': 7.8,
      'circle-color': '#172340',
      'circle-stroke-width': 3.2,
      'circle-stroke-color': '#ffffff',
    },
  })
}
function fit(canvas: Canvas, selection: Selection, animate = false) {
  const { map, gl } = canvas
  const { clientWidth: w, clientHeight: h } = map.getContainer()
  const mini = h < 480
  const hasKey = map.getContainer().parentElement?.matches('.layer-speeds,.layer-boardings')
  const side = Math.floor(Math.min(w * 0.2, 135))
  map.fitBounds(routeBounds(selection, gl), {
    duration: animate ? motion() : 0,
    maxZoom: 15.15,
    padding: {
      top: mini ? 62 : Math.min(104, h * 0.18),
      bottom: mini ? (hasKey ? 116 : 86) : Math.min(hasKey ? 154 : 120, h * 0.23),
      left: side,
      right: side,
    },
  })
}
function city({ map }: Canvas, animate = false) {
  const small = map.getContainer().clientHeight < 480
  map.fitBounds(
    [
      [-74.26, 40.49],
      [-73.695, 40.918],
    ],
    {
      duration: animate ? motion() : 0,
      padding: { top: small ? 60 : 74, bottom: small ? 82 : 128, left: 32, right: 58 },
    },
  )
}
const pos = (selection: Selection, id: number): Point => {
  const stop = selection.geo.stops[id]
  return [stop[1], stop[2]]
}
function nearestName(name: string) {
  return stopLabel(name)
    .replace(/ Term(inal)?$/, '')
    .replace(/ \/ Terminal$/, '')
    .replace(/ \/ Ramp .*$/, '')
    .replace(/ \/ Shopping Center$/, '')
}

export default function MapView({
  selection,
  counts,
  segments,
}: {
  selection: Selection
  counts?: Counts
  segments: Segment[]
}) {
  const { page, route, index, change, notify } = useApp()
  const { layer, from, to, mapArea } = page
  const focused = layer === 'speeds' ? segments.find((s) => s.key === page.segment) : undefined
  const { pattern, stop, dir, geo } = selection
  const root = useRef<HTMLDivElement>(null)
  const host = useRef<HTMLDivElement>(null)
  const tip = useRef<HTMLDivElement>(null)
  const [ready, setReady] = useState<Canvas>()
  const [fallback, setFallback] = useState(false)
  const [expanded, expand] = useState(false)
  const [plain, setPlain] = useState(false)
  const network = useData<Network>(layer === 'network' ? 'network' : null)
  const [level, setLevel] = useState(1)
  const [initialized, setInitialized] = useState(false)
  const live = useRef({ change, page, selection, route, notify })
  live.current = { change, page, selection, route, notify }
  const other = geo.directions.find((d) => d !== dir)
  const lookup = useMemo(() => new Map(index.routes.map((r) => [r.id, r])), [index])
  const values = useMemo(
    () => pattern.order.map((sid) => stopEstimate(counts, dir.id, sid, { from, to }).total),
    [pattern, counts, dir.id, from, to],
  )
  const max = Math.max(...values.map((v) => v || 0))
  const focusStop = useCallback((sid: number) => {
    const { change, selection: s } = live.current
    change({ dir: s.dir.id, path: s.path, stop: s.stop === sid ? 0 : sid })
  }, [])
  const goRoute = useCallback(
    (id: string) => live.current.change({ ...openRoute(id), layer: 'route' }),
    [],
  )
  useLayoutEffect(() => {
    const el = host.current!
    let cancelled = false
    let map: MapGL | undefined
    let timer: number | undefined
    import('maplibre-gl')
      .then((gl) => {
        if (cancelled) return
        gl.setWorkerUrl(new URL(workerUrl, document.baseURI).href)
        const m = new gl.Map({
          container: el,
          style: streetStyle(),
          attributionControl: false,
          center: [-73.97, 40.755],
          zoom: 11,
          minZoom: 8,
          maxZoom: 18,
          maxBounds: [
            [-75.2, 39.75],
            [-72.74, 41.7],
          ],
          pitchWithRotate: false,
          dragRotate: false,
          renderWorldCopies: false,
          fadeDuration: 100,
        })
        map = m
        m.touchZoomRotate.disableRotation()
        let initialized = false,
          tiles = false
        const prepare = () => {
          if (cancelled || initialized) return
          initialized = true
          setUp(m)
          fit({ map: m, gl }, live.current.selection)
          setReady({ map: m, gl })
        }
        m.once('style.load', prepare)
        m.once('load', prepare)
        m.on('sourcedata', (e) => {
          if (!tiles && e.sourceId === 'streets' && e.tile && e.tile.state === 'loaded') {
            tiles = true
            m.setPaintProperty('land', 'background-opacity', 1)
            m.setLayoutProperty('shore', 'visibility', 'none')
            setPlain(false)
          }
        })
        const locate = (p: { x: number; y: number }) => {
          const tolerance = window.matchMedia('(pointer:coarse)').matches ? 11 : 5
          const hits = m.queryRenderedFeatures(
            [
              [p.x - tolerance, p.y - tolerance],
              [p.x + tolerance, p.y + tolerance],
            ],
            { layers: ['dots', 'network-paths', 'segment-lines'] },
          )
          const dots = hits.filter((f) => f.layer.id === 'dots')
          const dist = (id: number) => {
            const coord = live.current.selection.geo.stops[id]
            if (!coord) return Infinity
            const q = m.project([coord[1], coord[2]])
            return (q.x - p.x) ** 2 + (q.y - p.y) ** 2
          }
          return dots.length
            ? dots.sort((a, b) => dist(+a.properties.sid) - dist(+b.properties.sid))[0]
            : hits[0]
        }
        m.on('click', (e) => {
          if (!initialized) return
          const f = locate(e.point)
          if (f?.properties.segment)
            live.current.change({
              segment: live.current.page.segment === f.properties.segment ? '' : f.properties.segment,
            })
          else if (f?.properties.sid) focusStop(+f.properties.sid)
          else if (f?.properties.id) goRoute(f.properties.id)
          else if (live.current.selection.stop) live.current.change({ stop: 0 })
        })
        let hovering = ''
        const hide = () => {
          if (tip.current) tip.current.hidden = true
          m.getCanvas().style.cursor = ''
          if (hovering && initialized) m.setFilter('network-selected', ['==', ['get', 'id'], ''])
          hovering = ''
        }
        m.on('mousemove', (e) => {
          const label = tip.current
          if (!initialized || !label || m.isMoving()) return
          const f = locate(e.point)
          if (!f) return hide()
          const props = f.properties
          const id = props.id || ''
          if (id !== hovering) m.setFilter('network-selected', ['==', ['get', 'id'], id])
          hovering = id
          m.getCanvas().style.cursor = 'pointer'
          const r = lookup.get(id)
          label.textContent = props.segment
            ? props.summary
            : r
              ? r.label + ' · ' + r.title
              : props.name + (live.current.page.layer === 'boardings' ? ' · ' + props.volume : '')
          label.hidden = false
          label.style.left =
            Math.max(
              6,
              Math.min(el.clientWidth - label.offsetWidth - 6, e.point.x - label.offsetWidth / 2),
            ) + 'px'
          label.style.top =
            (e.point.y < 70 ? e.point.y + 18 : e.point.y - label.offsetHeight - 15) + 'px'
        })
        m.on('mouseout', hide)
        m.on('movestart', hide)
        m.on('error', (e) => {
          if (!initialized && e.error?.message?.includes('WebGL')) setFallback(true)
        })
        timer = window.setTimeout(() => {
          if (!tiles) setPlain(true)
          if (!initialized) setFallback(true)
        }, 8500)
      })
      .catch(() => {
        if (!cancelled) setFallback(true)
      })
    return () => {
      cancelled = true
      clearTimeout(timer)
      map?.remove()
    }
  }, [focusStop, goRoute, lookup])

  useEffect(() => {
    if (!ready) return
    const { map: m, gl } = ready
    const active = m.getSource<GeoJSONSource>('active')!
    active.setData({
      type: 'Feature',
      properties: {},
      geometry: { type: 'LineString', coordinates: pattern.line },
    })
    const markers: GLMarker[] = []
    function placeMarker(
      sid: number,
      text: string,
      kind: 'start' | 'finish' | 'tag',
      anchor: 'left' | 'right' | 'center',
    ) {
      const el = document.createElement('button')
      el.className = 'map-label ' + kind + ' side-' + anchor
      el.ariaLabel = text + ' · Open stop ' + stopLabel(geo.stops[sid][0])
      const span = document.createElement('span')
      span.textContent = text
      el.append(span)
      el.onclick = (e) => {
        e.stopPropagation()
        focusStop(sid)
      }
      markers.push(
        new gl.Marker({
          element: el,
          anchor,
          offset: anchor === 'center' ? [0, 0] : anchor === 'left' ? [-7, 0] : [7, 0],
        })
          .setLngLat(pos(selection, sid))
          .addTo(m),
      )
    }
    const first = pattern.order[0],
      last = pattern.order.at(-1)!
    const span = Math.abs(geo.stops[first][1] - geo.stops[last][1])
    const close = span < 0.003 && Math.abs(geo.stops[first][2] - geo.stops[last][2]) < 0.003
    const side = geo.stops[first][1] <= geo.stops[last][1]
    if (layer !== 'network')
      placeMarker(first, nearestName(geo.stops[first][0]), 'start', side ? 'left' : 'right')
    if (!close && layer !== 'network')
      placeMarker(last, nearestName(geo.stops[last][0]), 'finish', side ? 'right' : 'left')
    if (pattern.order.length > 4 && layer === 'route') {
      const idx = Math.floor((pattern.order.length - 1) * 0.52)
      placeMarker(pattern.order[idx], route.label, 'tag', 'center')
    }
    if (!live.current.selection.stop && !live.current.page.segment && layer !== 'network')
      fit(ready, selection, initialized)
    setInitialized(true)
    return () => markers.forEach((marker) => marker.remove())
  }, [ready, pattern, geo, route, focusStop, layer])
  useEffect(() => {
    if (!ready) return
    const m = ready.map
    const data: FeatureCollection<GeoPoint> = {
      type: 'FeatureCollection',
      features: pattern.order.map((sid, i) => ({
        type: 'Feature',
        properties: {
          sid,
          name: stopLabel(geo.stops[sid][0]),
          volume: format(values[i]),
          size: max > 0 && Number.isFinite(values[i]) ? Math.sqrt(values[i] / max) : -1,
        },
        geometry: { type: 'Point', coordinates: pos(selection, sid) },
      })),
    }
    m.getSource<GeoJSONSource>('stops')!.setData(data)
    m.setLayoutProperty(
      'dots',
      'visibility',
      layer === 'speeds' || layer === 'network' ? 'none' : 'visible',
    )
    m.setPaintProperty(
      'dots',
      'circle-radius',
      layer === 'boardings'
        ? ['interpolate', ['linear'], ['get', 'size'], 0, 3, 1, 15]
        : [
            'interpolate',
            ['linear'],
            ['zoom'],
            9,
            2,
            11,
            pattern.order.length > 65 ? 2.6 : 4.1,
            13,
            4.6,
            16,
            6.4,
          ],
    )
    m.setPaintProperty(
      'dots',
      'circle-color',
      layer === 'boardings' ? ['case', ['<', ['get', 'size'], 0], '#c9d0d7', '#fd8b2f'] : '#fff',
    )
    m.setPaintProperty('dots', 'circle-stroke-color', layer === 'boardings' ? '#fff' : blue)
    m.setPaintProperty('dots', 'circle-stroke-width', layer === 'boardings' ? 1.6 : 2.25)
  }, [ready, pattern, geo, values, max, layer])
  useEffect(() => {
    if (!ready) return
    const m = ready.map
    for (const layerId of ['route-shadow', 'route-casing', 'route-path'])
      m.setLayoutProperty(layerId, 'visibility', layer === 'network' ? 'none' : 'visible')
    m.setPaintProperty('route-path', 'line-color', layer === 'speeds' ? '#909caa' : blue)
    const data: FeatureCollection<LineString> = {
      type: 'FeatureCollection',
      features:
        layer !== 'speeds'
          ? []
          : segments.map((s) => ({
              type: 'Feature',
              properties: {
                segment: s.key,
                summary: s.name + ' → ' + s.next + ' · ' + format(s.speed, 1) + ' mph',
                color: focused && s.key !== focused.key ? '#a4adbe' : speedColor(s.speed),
              },
              geometry: { type: 'LineString', coordinates: s.line },
            })),
    }
    m.getSource<GeoJSONSource>('segments')!.setData(data)
  }, [ready, segments, focused, layer])
  useEffect(() => {
    if (!ready) return
    const m = ready.map
    const data: FeatureCollection<LineString> = { type: 'FeatureCollection', features: [] }
    if (layer === 'network' && network.data) {
      for (const [id, paths] of Object.entries(network.data)) {
        if (mapArea && lookup.get(id)?.borough !== mapArea) continue
        for (const points of paths)
          data.features.push({
            type: 'Feature',
            properties: { id, area: lookup.get(id)?.borough },
            geometry: { type: 'LineString', coordinates: points },
          })
      }
    }
    m.getSource<GeoJSONSource>('network')!.setData(data)
    m.setFilter('network-selected', ['==', ['get', 'id'], ''])
  }, [ready, layer, network.data, route.id, lookup, mapArea])
  useEffect(() => {
    if (!ready) return
    const m = ready.map
    m.setFilter('chosen', ['==', ['get', 'sid'], stop || -1])
    if (focused) {
      const bounds = focused.line.reduce((b, p) => b.extend(p), new ready.gl.LngLatBounds())
      const mini = m.getContainer().clientHeight < 460
      m.fitBounds(bounds, {
        duration: motion(),
        maxZoom: 16,
        padding: { top: mini ? 58 : 108, bottom: mini ? 111 : 155, left: 62, right: 81 },
      })
    } else if (stop) {
      const mini = m.getContainer().clientHeight < 480
      m.easeTo({
        center: pos(selection, stop),
        zoom: Math.max(m.getZoom(), 14.7),
        offset: [0, mini ? -55 : -24],
        duration: motion(),
      })
    } else if (layer === 'network') city(ready, true)
    else fit(ready, selection, true)
  }, [ready, stop, pattern, layer, focused?.key])
  useEffect(() => {
    if (!ready) return
    const m = ready.map
    const observer = new ResizeObserver(() => {
      m.resize()
      if (live.current.page.layer === 'network') city(ready)
      else if (!live.current.selection.stop && !live.current.page.segment)
        fit(ready, live.current.selection)
    })
    observer.observe(m.getContainer())
    return () => observer.disconnect()
  }, [ready])
  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || document.querySelector('dialog[open]')) return
      if (expanded) expand(false)
      else if (focused) change({ segment: '' })
      else if (stop) change({ stop: 0 })
    }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [expanded, stop, focused, change])
  useEffect(() => {
    if (expanded) {
      const old = document.body.style.overflow
      document.body.style.overflow = 'hidden'
      return () => {
        document.body.style.overflow = old
      }
    }
  }, [expanded])
  const reset = () => {
    setLevel(1)
    if (ready && layer === 'network') {
      city(ready, true)
      return
    }
    if (stop || page.segment) change({ stop: 0, segment: '' })
    if (ready) fit(ready, selection, true)
  }
  const layers: [Layer, string, typeof RouteIcon][] = [
    ['route', 'Route', RouteIcon],
    ['boardings', 'Boardings', ChartNoAxesColumn],
    ['speeds', 'Speeds', Gauge],
    ['network', 'Network', NetworkIcon],
  ]
  return (
    <section
      className={'map-zone layer-' + layer + (expanded ? ' expanded' : '')}
      aria-label={route.label + ' route map'}
      ref={root}
    >
      <div className="map-host" ref={host} />
      {fallback && (
        <SimpleMap
          selection={selection}
          focusStop={focusStop}
          level={level}
          network={network.data}
          goRoute={goRoute}
          values={values}
        />
      )}
      <div className="map-top">
        {layer === 'network' ? (
          <Select
            label="Network borough"
            icon={<NetworkIcon size={16} />}
            className="map-dir float"
            value={mapArea}
            onChange={(area) => change({ mapArea: area })}
            options={['', ...boroughs].map(
              (area) =>
                [
                  area,
                  (area || 'All boroughs') +
                    ' · ' +
                    index.routes.filter((r) => !area || r.borough === area).length,
                ] as [string, string],
            )}
          />
        ) : (
          <button
            className="map-dir float"
            title={other ? 'Switch direction' : 'One direction in this schedule'}
            disabled={!other}
            onClick={() => other && change({ dir: other.id, path: 0, stop: 0, segment: '' })}
          >
            <BusFront size={17} />
            <span>
              To <b>{pattern.headsign}</b>
            </span>
            {other && <ArrowLeftRight size={16} />}
          </button>
        )}
        <IconButton
          className="float"
          label={expanded ? 'Exit full map' : 'Expand map'}
          onClick={() => expand(!expanded)}
        >
          {expanded ? <Minimize /> : <Expand />}
        </IconButton>
      </div>
      {(plain || fallback) && (
        <div className="map-status">Street map unavailable · showing route geometry</div>
      )}
      <div className="map-tools">
        <IconButton
          className="float"
          label={layer === 'network' ? 'Fit network' : 'Fit route'}
          onClick={reset}
        >
          <Focus size={20} />
        </IconButton>
        <div className="float">
          <IconButton
            label="Zoom in"
            onClick={() =>
              fallback
                ? setLevel((l) => Math.min(l * 1.4, 9))
                : ready?.map.zoomIn({ duration: motion() / 2 })
            }
          >
            <Plus />
          </IconButton>
          <IconButton
            label="Zoom out"
            onClick={() =>
              fallback
                ? setLevel((l) => Math.max(l / 1.4, 0.35))
                : ready?.map.zoomOut({ duration: motion() / 2 })
            }
          >
            <Minus />
          </IconButton>
        </div>
      </div>
      <div className="map-tip" hidden ref={tip} />
      {focused ? (
        <SegmentCard segment={focused} />
      ) : stop ? (
        <StopCard selection={selection} counts={counts} />
      ) : (
        <div className="map-bottom">
          {layer === 'boardings' && (
            <span className="map-key float">
              <i /> {route.fare === 'Q52-Q53' ? 'Q52 + Q53 · ' : ''}Est. boardings · max {format(max)}
            </span>
          )}
          {layer === 'speeds' && (
            <div className="map-key speed-key float">
              {speedColors.map((c, i) => (
                <span key={c}>
                  <i style={{ background: c }} />
                  {['<5', '5–8', '8–12', '12+'][i]}
                </span>
              ))}{' '}
              mph
            </div>
          )}
          {layer === 'network' && (
            <span className="map-key network-key float">
              {network.error ? (
                <button onClick={network.retry}>Retry network</button>
              ) : network.data ? (
                'Select a line to explore its route'
              ) : (
                'Loading network…'
              )}
            </span>
          )}
          <div role="group" aria-label="Map layers" className="map-layers float">
            {layers.map(([key, text, Icon]) => (
              <button
                key={key}
                aria-pressed={key === layer}
                onClick={() =>
                  change({
                    layer: key,
                    segment: '',
                    ...(key === 'speeds' ? { tab: 'service', stop: 0 } : {}),
                  })
                }
              >
                <Icon size={16} />
                {text}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="map-credit">
        <a href="https://openfreemap.org/" target="_blank" rel="noreferrer">
          OpenFreeMap
        </a>{' '}
        ·{' '}
        <a target="_blank" rel="noreferrer" href="https://openmaptiles.org/">
          OpenMapTiles
        </a>{' '}
        ·{' '}
        <a target="_blank" rel="noreferrer" href="https://www.openstreetmap.org/copyright">
          © OpenStreetMap
        </a>
      </div>
    </section>
  )
}

function SimpleMap({
  selection,
  focusStop,
  level,
  network,
  goRoute,
  values,
}: {
  selection: Selection
  focusStop: (sid: number) => void
  level: number
  network?: Network
  goRoute: (id: string) => void
  values: number[]
}) {
  const { page } = useApp()
  const [land, setLand] = useState<Point[][][]>([])
  useEffect(() => {
    fetch('./data/land.geojson')
      .then((r) => r.json())
      .then((v) => setLand(v.coordinates))
      .catch(() => {})
  }, [])
  const project = ([lng, lat]: Point) => [(lng + 74) * 758, -(lat - 40.7) * 1000] as Point
  const line = selection.pattern.line.map(project)
  const xs = line.map(([x]) => x),
    ys = line.map(([, y]) => y)
  const minX = Math.min(...xs),
    maxX = Math.max(...xs),
    minY = Math.min(...ys),
    maxY = Math.max(...ys)
  const dx = (Math.max(1, maxX - minX) * 1.4) / level,
    dy = (Math.max(1, maxY - minY) * 1.5) / level
  const [cx, cy] = selection.stop
    ? project(pos(selection, selection.stop))
    : [(maxX + minX) / 2, (maxY + minY) / 2]
  const r = Math.max(dx, dy) / 142
  return (
    <svg className="simple-map" viewBox={[cx - dx / 2, cy - dy / 2, dx, dy].join(' ')}>
      {land.map(([p], i) => (
        <polygon
          key={i}
          points={p.map(project).join(' ')}
          fill="#f1f1ed"
          stroke="white"
          strokeWidth={r / 5}
        />
      ))}
      {network &&
        Object.entries(network).map(([id, paths]) =>
          paths.map((path, i) => (
            <polyline
              key={id + i}
              points={path.map(project).join(' ')}
              fill="none"
              stroke="#73829f"
              strokeWidth={r * 0.35}
              onClick={() => goRoute(id)}
            />
          )),
        )}
      <polyline points={line.join(' ')} fill="none" stroke={blue} strokeWidth={r} />
      {selection.pattern.order.map((sid, i) => {
        const [x, y] = project(pos(selection, sid))
        const active = selection.stop === sid
        const size =
          page.layer === 'boardings'
            ? Math.sqrt((values[i] || 0) / Math.max(1, ...values.map((v) => v || 0))) * 2 + 0.5
            : 1
        return (
          <circle
            key={i}
            cx={x}
            cy={y}
            r={r * (active ? 1.6 : size)}
            fill={active ? '#16223a' : page.layer === 'boardings' ? '#fb8733' : 'white'}
            stroke={blue}
            strokeWidth={r * 0.45}
            onClick={() => focusStop(sid)}
          />
        )
      })}
    </svg>
  )
}
