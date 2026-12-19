import { useId, useLayoutEffect, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { clock, compact, days, daysLong, format } from './model'
import { peak } from './analytics'

export type Line = { name: string; values: number[]; color: string; dashed?: boolean }
const gridCeiling = (n: number) => {
  const x = Math.max(4, n) / 4
  const p = 10 ** Math.floor(Math.log10(x))
  return ([1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6, 7.5, 8, 10].find((v) => v * p >= x) ?? 10) * p
}

// The midpoint control points keep each segment inside the two source values.
function curve(values: number[], x: (n: number) => number, y: (n: number) => number) {
  return values
    .map((v, i) => {
      if (!i) return `M${x(i)} ${y(v)}`
      const diff = values[i] - values[i - 1]
      const slope = (a: number, b: number) => (a * b <= 0 ? 0 : (2 * a * b) / (a + b))
      const p = i > 1 ? slope(values[i - 1] - values[i - 2], diff) : diff
      const q = i + 1 < values.length ? slope(diff, values[i + 1] - v) : diff
      return `C${x(i - 2 / 3)} ${y(values[i - 1] + p / 3)} ${x(i - 1 / 3)} ${y(v - q / 3)} ${x(i)} ${y(v)}`
    })
    .join(' ')
}

function useWidth() {
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(440)
  useLayoutEffect(() => {
    const target = ref.current!
    const observe = () => setWidth(Math.max(180, Math.round(target.getBoundingClientRect().width)))
    observe()
    const listener = new ResizeObserver(observe)
    listener.observe(target)
    return () => listener.disconnect()
  }, [])
  return { ref, width }
}

export function Trend({
  lines,
  labels,
  ticks,
  height = 205,
  description = 'Average boardings',
  focus = -1,
  onSelect,
  formatValue = (n) => format(n),
  fixedCeiling,
}: {
  lines: Line[]
  labels: string[]
  ticks: [number, string][]
  height?: number
  description?: string
  focus?: number
  onSelect?: (n: number) => void
  formatValue?: (n: number) => string
  fixedCeiling?: number
}) {
  const uid = useId().replace(/:/g, '')
  const { width, ref } = useWidth()
  const [hover, setHover] = useState(-1)
  const shown = lines.filter((l) => l.values.length && l.values.every(Number.isFinite))
  if (!shown.length)
    return (
      <div ref={ref} className="empty">
        No observations for this selection.
      </div>
    )
  const n = labels.length
  const left = 38,
    right = 16,
    top = 15,
    bottom = 28
  const step = gridCeiling(Math.max(...shown.flatMap((l) => l.values)))
  const ceiling = fixedCeiling ?? step * 4
  const x = (i: number) => (n <= 1 ? width / 2 : left + (i * (width - left - right)) / (n - 1))
  const y = (v: number) => top + (height - top - bottom) * (1 - v / ceiling)
  const pointer = hover >= 0 && hover < n ? hover : focus
  const active = pointer >= 0 && pointer < n
  const select = (offset: number) =>
    Math.max(0, Math.min(n - 1, Math.round(((offset - left) / (width - right - left)) * (n - 1))))
  const key = (e: KeyboardEvent) => {
    if (['ArrowRight', 'ArrowLeft', 'End', 'Home', 'Escape', 'Enter'].includes(e.key)) {
      e.preventDefault()
      if (e.key === 'Enter') {
        if (active) onSelect?.(pointer)
        return
      }
      if (e.key === 'Escape') {
        setHover(-1)
        onSelect?.(-1)
        return
      }
      const i =
        e.key === 'End'
          ? n - 1
          : e.key === 'Home'
            ? 0
            : (active ? pointer : 0) + (e.key === 'ArrowLeft' ? -1 : 1)
      setHover(Math.min(n - 1, Math.max(0, i)))
    }
  }
  return (
    <div className="chart" ref={ref} style={{ height }}>
      <svg
        width="100%"
        height={height}
        role="slider"
        aria-label={description}
        aria-valuemin={0}
        aria-valuemax={n - 1}
        aria-valuenow={active ? pointer : 0}
        aria-valuetext={
          labels[active ? pointer : 0] +
          ', ' +
          shown.map((l) => l.name + ' ' + formatValue(l.values[active ? pointer : 0])).join(', ')
        }
        tabIndex={0}
        onKeyDown={key}
        onFocus={() => {
          if (!active) setHover(0)
        }}
        onBlur={() => setHover(-1)}
        onPointerMove={(e) => {
          if (e.pointerType === 'mouse')
            setHover(select(e.clientX - e.currentTarget.getBoundingClientRect().left))
        }}
        onPointerLeave={() => setHover(-1)}
        onClick={(e) => {
          const i = select(e.clientX - e.currentTarget.getBoundingClientRect().left)
          if (onSelect) {
            onSelect(focus === i ? -1 : i)
            setHover(-1)
          } else setHover(i)
        }}
      >
        <defs>
          {shown.map((l, k) => (
            <linearGradient id={uid + 'fill' + k} key={l.name} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor={l.color} stopOpacity={k === 0 ? 0.16 : 0.105} />
              <stop offset="1" stopColor={l.color} stopOpacity=".012" />
            </linearGradient>
          ))}
        </defs>
        {[0, 1, 2, 3, 4].map((i) => {
          const v = (ceiling * i) / 4
          return (
            <g key={i}>
              <line
                x1={left}
                x2={width - right + 3}
                y1={y(v)}
                y2={y(v)}
                stroke="#dfe4ec"
                strokeDasharray={i ? '3 4' : '0'}
              />
              <text x={left - 9} y={y(v) + 4} textAnchor="end">
                {v >= 1000 ? +(v / 1000).toFixed(2) + 'k' : +v.toFixed(1)}
              </text>
            </g>
          )
        })}
        {ticks.map(([i, t]) => (
          <text key={i} x={x(i)} y={height - 5} textAnchor={n > 1 && i === n - 1 ? 'end' : 'middle'}>
            {t}
          </text>
        ))}
        {shown.map((l, k) => (
          <path
            key={l.name}
            fill={`url(#${uid}fill${k})`}
            d={curve(l.values, x, y) + ` L${x(n - 1)} ${y(0)} L${x(0)} ${y(0)} Z`}
          />
        ))}
        {shown.map((l) => (
          <g key={l.name}>
            <path
              d={curve(l.values, x, y)}
              fill="none"
              stroke={l.color}
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="2.65"
              strokeDasharray={l.dashed ? '5 4' : undefined}
            />
            {(peak(l.values) >= 0 || n === 1) && !active && (
              <circle
                r="4.5"
                fill={l.color}
                stroke="#fff"
                strokeWidth="2"
                cx={x(Math.max(0, peak(l.values)))}
                cy={y(Math.max(...l.values))}
              />
            )}
          </g>
        ))}
        {active && (
          <g>
            <line
              x1={x(pointer)}
              x2={x(pointer)}
              y1={top}
              y2={y(0)}
              stroke="#66788d"
              strokeDasharray="3 3"
            />
            {shown.map((l) => (
              <circle
                key={l.name}
                r={5}
                fill={l.color}
                cx={x(pointer)}
                cy={y(l.values[pointer])}
                stroke="white"
                strokeWidth="2.4"
              />
            ))}
          </g>
        )}
      </svg>
      {active && (
        <div
          className="chart-tip"
          style={{
            left: Math.min(
              width - 155,
              Math.max(0, x(pointer) + (x(pointer) > width * 0.55 ? -161 : 10)),
            ),
          }}
        >
          <b>{labels[pointer]}</b>
          {shown.map((l) => (
            <div key={l.name}>
              <i style={{ background: l.color }} />
              {l.name}
              <strong>{formatValue(l.values[pointer])}</strong>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
export const hourLabels = Array.from({ length: 24 }, (_, i) => clock(i) + ' – ' + clock(i + 1))
export const hourTicks: [number, string][] = [
  [0, '12am'],
  [4, '4am'],
  [8, '8am'],
  [12, '12pm'],
  [16, '4pm'],
  [20, '8pm'],
  [23, '11pm'],
]
export function Legend({ lines }: { lines: Line[] }) {
  return (
    <div className="legend">
      {lines.map((l) => (
        <span key={l.name}>
          <i style={{ background: l.color }} />
          {l.name}
        </span>
      ))}
    </div>
  )
}

export function Heatmap({ cells }: { cells: number[][] }) {
  const max = Math.max(...cells.flat())
  const [selected, set] = useState<number | null>(null)
  const [hover, setHover] = useState<number | null>(null)
  const idx = hover ?? selected ?? cells.flat().indexOf(max)
  const w = Math.floor(idx / 24),
    hour = idx % 24
  const btns = useRef<(HTMLButtonElement | null)[]>([])
  function key(e: KeyboardEvent, i: number) {
    const jump = (
      { ArrowRight: 1, ArrowLeft: -1, ArrowUp: -24, ArrowDown: 24 } as Record<string, number>
    )[e.key]
    if (jump) {
      e.preventDefault()
      const j = Math.max(0, Math.min(167, i + jump))
      btns.current[j]?.focus()
      set(j)
    }
  }
  return (
    <div className="heatmap">
      <div className="heat-grid" onMouseLeave={() => setHover(null)}>
        {cells.map((row, j) => (
          <div key={j} className="heat-row">
            <span>{days[j]}</span>
            {row.map((v, i) => {
              const k = j * 24 + i
              return (
                <button
                  key={k}
                  ref={(el) => {
                    btns.current[k] = el
                  }}
                  aria-label={daysLong[j] + ', ' + clock(i) + ', ' + format(v, 1) + ' average boardings'}
                  style={{
                    backgroundColor: `color-mix(in srgb, #1847dc ${max ? Math.round(Math.sqrt(v / max) * 100) : 0}%, #f1f5fc)`,
                  }}
                  tabIndex={k === (selected ?? cells.flat().indexOf(max)) ? 0 : -1}
                  onKeyDown={(e) => key(e, k)}
                  onFocus={() => set(k)}
                  onMouseEnter={() => setHover(k)}
                  onClick={() => set(k)}
                  className={idx === k ? 'current' : ''}
                />
              )
            })}
          </div>
        ))}
        <div className="heat-ticks">
          {[0, 4, 8, 12, 16, 20].map((i) => (
            <span key={i}>{clock(i, true)}</span>
          ))}
        </div>
      </div>
      <div className="heat-readout">
        <span>
          {daysLong[w]} · {clock(hour)}
          <b> {format(cells[w][hour], 1)}</b>
        </span>
        <span className="scale">
          0<i />
          {compact(max)}
        </span>
      </div>
    </div>
  )
}
