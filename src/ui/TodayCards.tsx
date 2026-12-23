import { useEffect, useState } from 'react'
import { addDays, formatDay, weekStart } from '../domain/dates'
import { applyQuick, parseQuick, type Quick } from '../domain/quickAdd'
import type { AppData, CheckIn } from '../domain/types'
import { makeId, type Store } from '../store/useStore'

export function DayRing({ done, total }: { done: number; total: number }) {
  const pct = total ? Math.round((done / total) * 100) : 0
  return (
    <div className="ring-day" style={{ background: `conic-gradient(var(--gold) ${pct}%, var(--line) 0)` }} role="img" aria-label={`${pct}% do dia concluído`}>
      <span><strong>{pct}%</strong><small>do dia</small></span>
    </div>
  )
}

export function WeekStrip({ store }: { store: Store }) {
  const { data, today } = store
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart(today), i))
  return (
    <ol className="week">
      {days.map((d) => {
        const n = data.completions.filter((c) => c.date === d).length
        return (
          <li key={d} aria-current={d === today ? 'date' : undefined} aria-label={`${formatDay(d)}: ${n} concluídas`}>
            <small>{formatDay(d, { weekday: 'short' }).replace('.', '')}</small>
            <strong>{Number(d.slice(8))}</strong>
            <i style={{ width: `${Math.min(100, n * 20)}%` }} />
          </li>
        )
      })}
    </ol>
  )
}

const describe = (q: Quick): string => {
  if (q.kind === 'agua') return `${q.ml} ml de água`
  if (q.kind === 'sono') return `${q.hours.toLocaleString('pt-BR')} h de sono`
  if (q.kind === 'gasto') return `gasto de R$ ${q.amount.toFixed(2).replace('.', ',')} (${q.description})`
  if (q.kind === 'evento') return `compromisso "${q.title}" em ${formatDay(q.date, { weekday: 'short', day: 'numeric', month: 'short' })} às ${q.start}`
  return `tarefa "${q.title}"${q.due ? ` até ${formatDay(q.due, { day: 'numeric', month: 'short' })}` : ''}`
}

export function QuickAdd({ store }: { store: Store }) {
  const { today, update } = store
  const [text, setText] = useState('')
  const [last, setLast] = useState<{ label: string; before: AppData } | null>(null)
  const preview = parseQuick(text, today)

  return (
    <form
      className="quick"
      onSubmit={(e) => {
        e.preventDefault()
        if (!preview) return
        update((d) => {
          setLast({ label: describe(preview), before: d })
          return applyQuick(d, preview, today, makeId())
        })
        setText('')
      }}
    >
      <div className="row nowrap">
        <input id="quick" value={text} onChange={(e) => setText(e.target.value)} aria-label="Adicionar qualquer coisa" placeholder="dentista ter 16h, café 4,50, água 300…" />
        <button className="btn" type="submit" disabled={!preview}>Adicionar</button>
      </div>
      {preview && <span className="meta">Vai criar: {describe(preview)}</span>}
      {!preview && last && (
        <span className="meta" role="status">
          Criado: {last.label}
          <button type="button" className="link" onClick={() => { update(() => last.before); setLast(null) }}>Desfazer</button>
        </span>
      )}
    </form>
  )
}

const MOODS = ['Péssimo', 'Ruim', 'Ok', 'Bom', 'Ótimo']

export function CheckInCard({ store }: { store: Store }) {
  const { data, today, update } = store
  const current = data.checkins.find((c) => c.date === today)
  const set = (patch: Partial<CheckIn>) =>
    update((d) => {
      const entry = { ...d.checkins.find((c) => c.date === today), ...patch, date: today }
      return { ...d, checkins: [...d.checkins.filter((c) => c.date !== today), entry] }
    })

  return (
    <section className="panel">
      <h2>Como você está?</h2>
      <div className="scale" role="group" aria-label="Energia">
        <span>Energia</span>
        {[1, 2, 3, 4, 5].map((n) => <button key={n} aria-pressed={current?.energy === n} onClick={() => set({ energy: n })}>{n}</button>)}
      </div>
      <div className="scale" role="group" aria-label="Humor">
        <span>Humor</span>
        {MOODS.map((m, i) => <button key={m} aria-pressed={current?.mood === i + 1} onClick={() => set({ mood: i + 1 })}>{m}</button>)}
      </div>
      <input id="note" aria-label="Uma linha sobre hoje" placeholder="Uma linha sobre hoje" value={current?.note ?? ''} onChange={(e) => set({ note: e.target.value })} />
      {current?.energy !== undefined && current.energy <= 2 && <span className="meta">Energia baixa: deixei o dia mais leve.</span>}
    </section>
  )
}

export function FocusTimer({ store }: { store: Store }) {
  const { data, today, update } = store
  const [now, setNow] = useState(Date.now())
  const timer = data.timer
  useEffect(() => {
    if (!timer) return
    setNow(Date.now())
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [timer])

  const elapsed = timer ? Math.max(0, Math.floor((now - timer.startedAt) / 1000)) : 0
  const left = timer ? Math.max(0, timer.minutes * 60 - elapsed) : 0
  const finish = (minutes: number) =>
    update((d) => (d.timer ? { ...d, timer: null, focus: minutes ? [...d.focus, { id: makeId(), date: today, minutes }] : d.focus } : d))

  useEffect(() => {
    if (timer && left === 0 && elapsed > 0) finish(timer.minutes)
  }, [timer, left, elapsed])

  const total = data.focus.filter((f) => f.date === today).reduce((s, f) => s + f.minutes, 0)

  return (
    <section className="panel">
      <h2>Foco</h2>
      {timer ? (
        <>
          <span className="timer" role="timer">{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</span>
          <div className="row">
            <button className="btn" onClick={() => finish(Math.floor(elapsed / 60))}>Encerrar e registrar</button>
            <button className="btn ghost" onClick={() => finish(0)}>Cancelar</button>
          </div>
        </>
      ) : (
        <div className="row">
          {[15, 25, 50].map((m) => <button key={m} className="btn ghost" onClick={() => update((d) => ({ ...d, timer: { startedAt: Date.now(), minutes: m } }))}>Focar {m} min</button>)}
        </div>
      )}
      <span className="meta">{total} min focados hoje</span>
    </section>
  )
}

export const Glass = ({ value, max }: { value: number; max: number }) => (
  <div className="glass" aria-hidden="true"><i style={{ height: `${Math.min(100, (value / Math.max(1, max)) * 100)}%` }} /></div>
)
