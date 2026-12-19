import { useEffect, useId, useRef, useState } from 'react'
import type { ReactNode, ButtonHTMLAttributes } from 'react'
import { ArrowRight, CalendarDays, Check, ChevronDown, Download, Share2, X } from 'lucide-react'
import { useApp } from './context'
import { dateLabel, rangeLabel } from './model'
import { urlFor } from './state'

export function IconButton({
  label,
  children,
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={'icon-button ' + className}
      {...props}
    >
      {children}
    </button>
  )
}

export function Select({
  label,
  value,
  options,
  onChange,
  icon,
  className = '',
  disabled = false,
}: {
  label: string
  value: string | number
  options: Record<string, string> | [string, string][]
  onChange: (v: string) => void
  icon?: ReactNode
  className?: string
  disabled?: boolean
}) {
  const entries = Array.isArray(options) ? options : Object.entries(options)
  return (
    <label className={'pick ' + className + (disabled ? ' disabled' : '')}>
      {icon}
      <span>{entries.find(([k]) => String(value) === k)?.[1]}</span>
      <ChevronDown size={15} />
      <select
        aria-label={label}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.currentTarget.value)}
      >
        {entries.map(([v, text]) => (
          <option key={v} value={v}>
            {text}
          </option>
        ))}
      </select>
    </label>
  )
}

export function Segments<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T
  options: [T, string][]
  onChange: (v: T) => void
}) {
  return (
    <div className="segments" role="group" aria-label={label}>
      {options.map(([k, v]) => (
        <button key={k} aria-pressed={value === k} onClick={() => onChange(k)}>
          {v}
        </button>
      ))}
    </div>
  )
}

export function RouteChip({
  label,
  small = false,
  color,
}: {
  label: string
  small?: boolean
  color?: string
}) {
  return (
    <span
      className={'route-chip' + (small ? ' small' : '')}
      style={color ? { background: color } : undefined}
    >
      {label}
    </span>
  )
}

export function Loading({
  error,
  retry,
  message = 'Loading data…',
}: {
  error?: boolean
  retry?: () => void
  message?: string
}) {
  return (
    <div role="status" className="loadbox">
      {error ? (
        <>
          <p>Couldn’t load this data. Check your connection and try again.</p>
          <button className="btn" onClick={retry}>
            Try again
          </button>
        </>
      ) : (
        <>
          <span className="spinner" />
          {message}
        </>
      )}
    </div>
  )
}
export function Dialog({
  label,
  close,
  children,
  className = '',
}: {
  label: string
  close: () => void
  children: ReactNode
  className?: string
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => {
    const el = dialog.current!
    const old = document.activeElement as HTMLElement | null
    el.showModal()
    el.querySelector<HTMLElement>('[data-autofocus]')?.focus()
    return () => {
      el.close()
      old?.focus({ preventScroll: true })
    }
  }, [])
  return (
    <dialog
      ref={dialog}
      aria-labelledby={id}
      className={className}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          const box = e.currentTarget.getBoundingClientRect()
          if (
            e.clientX < box.left ||
            e.clientX > box.right ||
            e.clientY < box.top ||
            e.clientY > box.bottom
          )
            close()
        }
      }}
    >
      <div className="dialog-head">
        <h2 id={id}>{label}</h2>
        <IconButton label="Close dialog" onClick={close}>
          <X size={21} />
        </IconButton>
      </div>
      {children}
    </dialog>
  )
}

export function PeriodButton() {
  const { period, index, page } = useApp()
  return (
    <button
      className="period btn"
      aria-label={'Choose date range, ' + rangeLabel(index.meta, page)}
      onClick={period}
    >
      <CalendarDays size={16} />
      {rangeLabel(index.meta, page)}
      <ChevronDown size={14} />
    </button>
  )
}

export function PeriodDialog({ close }: { close: () => void }) {
  const {
    index: { meta },
    page,
    change,
  } = useApp()
  const [from, setFrom] = useState(page.from),
    [to, setTo] = useState(page.to)
  const opts = meta.months.map((m, i): [string, string] => [String(i), dateLabel(m)])
  const end = meta.months.length - 1
  return (
    <Dialog label="Date range" close={close} className="period-dialog">
      <div className="dialog-body">
        <p>
          Use complete months for ridership and service metrics. Schedules use three fixed reference
          dates.
        </p>
        <div className="quick-ranges">
          {[12, 6, 3, 1].map((n) => (
            <button
              className="btn"
              aria-pressed={from === end - n + 1 && to === end}
              key={n}
              onClick={() => {
                setFrom(end - n + 1)
                setTo(end)
              }}
            >
              {n === 1 ? 'Latest month' : n + ' months'}
            </button>
          ))}
        </div>
        <div className="month-range">
          <div>
            <span>From</span>
            <Select
              value={from}
              options={opts}
              label="Start month"
              onChange={(v) => {
                setFrom(+v)
                setTo(Math.max(+v, to))
              }}
            />
          </div>
          <ArrowRight size={18} />
          <div>
            <span>Through</span>
            <Select
              value={to}
              options={opts}
              label="End month"
              onChange={(v) => {
                setTo(+v)
                setFrom(Math.min(+v, from))
              }}
            />
          </div>
        </div>
        <h3>Jump to a single month</h3>
        <div className="month-grid">
          {opts.map(([k, m], i) => (
            <button
              key={k}
              aria-pressed={i === from && i === to}
              onClick={() => {
                setFrom(i)
                setTo(i)
              }}
            >
              {m}
            </button>
          ))}
        </div>
        <div className="dialog-foot">
          <button
            className="btn"
            onClick={() => {
              setFrom(0)
              setTo(end)
            }}
          >
            Reset
          </button>
          <button
            className="btn primary"
            onClick={() => {
              change({
                from,
                to,
                date: '',
                chart: from === to && page.chart === 'month' ? 'hour' : page.chart,
              })
              close()
            }}
          >
            Apply dates
          </button>
        </div>
      </div>
    </Dialog>
  )
}

export function Share() {
  const { page, index, notify } = useApp()
  const [done, set] = useState(false)
  const [link, setLink] = useState('')
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current)
    },
    [],
  )
  async function copy() {
    const url = new URL(urlFor(index, page), location.href).href
    try {
      await navigator.clipboard.writeText(url)
      set(true)
      notify('Link copied to clipboard')
      if (timer.current) clearTimeout(timer.current)
      timer.current = setTimeout(() => set(false), 2200)
    } catch {
      setLink(url)
    }
  }
  return (
    <>
      <button className="share btn" onClick={copy} aria-label="Share this view">
        {done ? <Check size={16} /> : <Share2 size={16} />}
        <span>{done ? 'Copied' : 'Share'}</span>
      </button>
      {link && (
        <Dialog label="Share this view" close={() => setLink('')}>
          <div className="dialog-body">
            <input
              aria-label="Share link"
              className="input"
              value={link}
              readOnly
              data-autofocus
              onFocus={(e) => e.currentTarget.select()}
            />
          </div>
        </Dialog>
      )}
    </>
  )
}

export function downloadCsv(file: string, rows: (number | string | null | undefined)[][]) {
  const cell = (x: number | string | null | undefined) => {
    if (x == null || (typeof x === 'number' && !Number.isFinite(x))) return ''
    const v = typeof x === 'string' && /^\s*[=+\-@]/.test(x) ? "'" + x : String(x)
    return '"' + v.replaceAll('"', '""') + '"'
  }
  const blob = new Blob(['\uFEFF', rows.map((row) => row.map(cell).join(',')).join('\r\n')], {
    type: 'text/csv;charset=utf-8',
  })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = file + '.csv'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

export function Export({ onClick, label = 'Export CSV' }: { onClick: () => void; label?: string }) {
  return (
    <button className="link-btn" onClick={onClick}>
      <Download size={15} />
      {label}
    </button>
  )
}
