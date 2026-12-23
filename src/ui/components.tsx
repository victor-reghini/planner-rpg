import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { areaById, areaColor, AREAS } from '../domain/areas'
import { addDays, formatDay } from '../domain/dates'
import type { LoadLevel } from '../domain/engine'
import type { AreaId } from '../domain/types'

export function Meter({ value, max, color = 'var(--accent)', label }: { value: number; max: number; color?: string; label: string }) {
  const pct = Math.max(0, Math.min(100, (value / Math.max(1, max)) * 100))
  return (
    <div className="meter" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={value}>
      <span style={{ width: `${pct}%`, background: color }} />
    </div>
  )
}

export function AreaTag({ id }: { id: AreaId }) {
  return (
    <span className="tag">
      <i style={{ background: areaColor(id) }} />
      {areaById(id).name}
    </span>
  )
}

export function AreaSelect({ name, value }: { name: string; value: AreaId }) {
  return (
    <select id={name} name={name} defaultValue={value}>
      {AREAS.map((a) => (
        <option key={a.id} value={a.id}>{a.name}</option>
      ))}
    </select>
  )
}

const LOAD_LABEL: Record<LoadLevel, string> = { leve: '○ Dia leve', normal: '◐ Dia normal', corrido: '● Dia corrido' }

export const LoadChip = ({ load }: { load: LoadLevel }) => <span className={`chip load-${load}`}>{LOAD_LABEL[load]}</span>

export function Field({ label, htmlFor, children }: { label: string; htmlFor: string; children: ReactNode }) {
  return (
    <label className="field" htmlFor={htmlFor}>
      <span>{label}</span>
      {children}
    </label>
  )
}

/** Painel de formulário. Recebe os campos e devolve um FormData ao salvar. */
export function Sheet({ title, onClose, onSubmit, submit = 'Salvar', children }: {
  title: string
  onClose: () => void
  onSubmit: (form: FormData) => void
  submit?: string
  children: ReactNode
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const handle = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    onSubmit(new FormData(e.currentTarget))
    onClose()
  }

  return (
    <div className="overlay" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <form className="sheet" role="dialog" aria-modal="true" aria-label={title} onSubmit={handle}>
        <h2>{title}</h2>
        {children}
        <div className="row end">
          <button type="button" className="btn ghost" onClick={onClose}>Cancelar</button>
          <button type="submit" className="btn">{submit}</button>
        </div>
      </form>
    </div>
  )
}

export function ConfirmButton({ children, confirm, onConfirm }: { children: ReactNode; confirm: string; onConfirm: () => void }) {
  const [armed, setArmed] = useState(false)
  useEffect(() => {
    if (!armed) return
    const id = setTimeout(() => setArmed(false), 3500)
    return () => clearTimeout(id)
  }, [armed])
  return (
    <button type="button" className={`btn ghost ${armed ? 'danger' : ''}`} onClick={() => (armed ? (setArmed(false), onConfirm()) : setArmed(true))}>
      {armed ? confirm : children}
    </button>
  )
}

/** Barras de um único indicador nos últimos dias. Toque numa barra para ler o valor. */
export function DayBars({ title, points, color, format, limit, limitLabel }: {
  title: string
  points: { date: string; value: number | undefined }[]
  color: string
  format: (v: number) => string
  limit?: number
  limitLabel?: string
}) {
  const [picked, setPicked] = useState<string | null>(null)
  const max = Math.max(1, limit ?? 0, ...points.map((p) => p.value ?? 0))
  const lastWithValue = [...points].reverse().find((p) => p.value !== undefined)
  const shown = points.find((p) => p.date === picked) ?? lastWithValue

  return (
    <figure className="chart">
      <figcaption>
        <strong>{title}</strong>
        <span className="readout">
          {shown?.value !== undefined ? `${formatDay(shown.date, { weekday: 'short', day: 'numeric' })}: ${format(shown.value)}` : 'Sem registros'}
        </span>
      </figcaption>
      <div className="bars">
        {limit !== undefined && (
          <div className="limit" style={{ bottom: `${(limit / max) * 100}%` }}>
            <span>{limitLabel}</span>
          </div>
        )}
        {points.map((p) => (
          <button
            type="button"
            key={p.date}
            className={p.date === shown?.date ? 'on' : ''}
            onPointerEnter={() => setPicked(p.date)}
            onFocus={() => setPicked(p.date)}
            onClick={() => setPicked(p.date)}
            aria-label={`${formatDay(p.date)}: ${p.value === undefined ? 'sem registro' : format(p.value)}`}
          >
            <i style={{ height: `${((p.value ?? 0) / max) * 100}%`, background: color }} />
          </button>
        ))}
      </div>
      <div className="axis" aria-hidden="true">
        {points.map((p) => (
          <span key={p.date}>{formatDay(p.date, { weekday: 'narrow' })}</span>
        ))}
      </div>
    </figure>
  )
}

/** Evolução de uma medida no tempo. Toque num ponto para ler o valor. */
export function LineChart({ title, points, format, color = 'var(--accent)' }: {
  title: string
  points: { date: string; value: number }[]
  format: (v: number) => string
  color?: string
}) {
  const [picked, setPicked] = useState<number | null>(null)
  if (!points.length) return <p className="empty">Sem registros de {title.toLowerCase()} ainda.</p>
  const i = picked !== null && picked < points.length ? picked : points.length - 1
  const values = points.map((p) => p.value)
  const lo = Math.min(...values), hi = Math.max(...values)
  const pad = (hi - lo) * 0.15 || 1
  const x = (k: number) => (points.length === 1 ? 160 : 8 + (k * 304) / (points.length - 1))
  const y = (v: number) => 100 - ((v - lo + pad) / (hi - lo + pad * 2)) * 90
  const day = (d: string) => formatDay(d, { day: 'numeric', month: 'short' })
  return (
    <figure className="chart">
      <figcaption>
        <strong>{title}</strong>
        <span className="readout">{day(points[i]!.date)}: {format(points[i]!.value)}</span>
      </figcaption>
      <svg viewBox="0 0 320 108" role="img" aria-label={points.map((p) => `${day(p.date)}: ${format(p.value)}`).join('; ')}>
        {[10, 55, 100].map((g) => <line key={g} x1={0} x2={320} y1={g} y2={g} className="ring" />)}
        <polyline points={points.map((p, k) => `${x(k)},${y(p.value)}`).join(' ')} fill="none" stroke={color} strokeWidth={2} />
        {points.map((p, k) => (
          <g key={p.date} onPointerEnter={() => setPicked(k)} onClick={() => setPicked(k)}>
            <circle cx={x(k)} cy={y(p.value)} r={k === i ? 6 : 4} fill={color} stroke="var(--surface)" strokeWidth={2} />
            <circle cx={x(k)} cy={y(p.value)} r={14} fill="transparent" />
          </g>
        ))}
      </svg>
      <div className="between meta"><span>{day(points[0]!.date)}</span><span>{day(points[points.length - 1]!.date)}</span></div>
    </figure>
  )
}

export const PageHead = ({ title, children }: { title: string; children?: ReactNode }) => (
  <>
    <a className="back" href="#vida">‹ Vida</a>
    <div className="title-row">
      <h1>{title}</h1>
      <div className="row">{children}</div>
    </div>
  </>
)

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="segmented">
      {options.map(([id, label]) => (
        <button key={id} type="button" aria-pressed={value === id} onClick={() => onChange(id)}>{label}</button>
      ))}
    </div>
  )
}

export const last7 = (today: string) => Array.from({ length: 7 }, (_, i) => addDays(today, i - 6))
