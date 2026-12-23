import { useState } from 'react'
import { areaColor, AREAS, areaById } from '../domain/areas'
import { addDays, formatDay, formatDuration } from '../domain/dates'
import { goalProgress } from '../domain/engine'
import { areaXp, levelFor } from '../domain/game'
import type { AreaId, Metric } from '../domain/types'
import { makeId, type Store } from '../store/useStore'
import { ConfirmButton, DayBars, Field, Meter, Sheet } from './components'

const money = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

export function Life({ store }: { store: Store }) {
  const [area, setArea] = useState<AreaId>('fisico')
  const { data, today } = store
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6))
  const level = levelFor(areaXp(data.completions, area), 60, 30)
  const color = areaColor(area)

  const minutesBy = (date: string) =>
    data.completions.filter((c) => c.area === area && c.date === date).reduce((s, c) => s + c.minutes, 0)
  const metric = (key: Exclude<keyof Metric, 'date'>) => days.map((date) => ({ date, value: data.metrics.find((m) => m.date === date)?.[key] }))

  const goals = data.goals.filter((g) => g.area === area)

  return (
    <>
      <h1>Vida</h1>
      <div className="chips" role="tablist">
        {AREAS.map((a) => (
          <button key={a.id} role="tab" aria-selected={area === a.id} onClick={() => setArea(a.id)}>
            <i style={{ background: areaColor(a.id) }} />
            {a.name}
          </button>
        ))}
      </div>

      <section className="panel">
        <h2>{areaById(area).attribute} nível {level.level}</h2>
        <Meter value={level.into} max={level.needed} color={color} label={`XP de ${areaById(area).name}`} />
        <span className="meta">{level.into}/{level.needed} XP</span>
        {goals.map((g) => (
          <div key={g.id}>
            <span className="meta">{g.title}: {goalProgress(g, data.tasks, data.completions).toLocaleString('pt-BR')} de {g.target.toLocaleString('pt-BR')} {g.unit}</span>
          </div>
        ))}
      </section>

      <DayBars title="Tempo em missões" color={color} format={formatDuration} points={days.map((date) => ({ date, value: minutesBy(date) }))} />

      {area === 'fisico' && (
        <>
          <DayBars title="Sono" color={color} format={(v) => `${v.toLocaleString('pt-BR')} h`} points={metric('sleepHours')} />
          <DayBars title="Passos" color={color} format={(v) => v.toLocaleString('pt-BR')} points={metric('steps')} />
          <DayBars title="Treino" color={color} format={formatDuration} points={metric('workoutMinutes')} />
          <MetricButton store={store} fields={[['sleepHours', 'Horas de sono', 24], ['steps', 'Passos', 200000], ['workoutMinutes', 'Treino (min)', 1440]]} />
        </>
      )}
      {area === 'lazer' && (
        <>
          <DayBars title="Tempo de tela" color={color} format={formatDuration} points={metric('screenMinutes')} limit={data.settings.screenLimitMinutes} limitLabel="limite" />
          <MetricButton store={store} fields={[['screenMinutes', 'Tempo de tela (min)', 1440]]} />
        </>
      )}
      {area === 'financas' && <Finances store={store} />}
    </>
  )
}

function MetricButton({ store, fields }: { store: Store; fields: [Exclude<keyof Metric, 'date'>, string, number][] }) {
  const [open, setOpen] = useState(false)
  const { data, today, update } = store
  const current = data.metrics.find((m) => m.date === today)

  const save = (f: FormData) => {
    const date = String(f.get('date'))
    update((d) => {
      const next: Metric = { ...d.metrics.find((m) => m.date === date), date }
      for (const [key] of fields) {
        const raw = String(f.get(key) ?? '')
        if (raw !== '') next[key] = Number(raw)
      }
      return { ...d, metrics: [...d.metrics.filter((m) => m.date !== date), next] }
    })
  }

  return (
    <>
      <button className="btn" onClick={() => setOpen(true)}>Registrar medidas</button>
      {open && (
        <Sheet title="Registrar medidas" onClose={() => setOpen(false)} onSubmit={save}>
          <Field label="Data" htmlFor="date"><input id="date" name="date" type="date" required defaultValue={today} max={today} /></Field>
          {fields.map(([key, label, max]) => (
            <Field key={key} label={label} htmlFor={key}>
              <input id={key} name={key} type="number" min={0} max={max} step="any" inputMode="decimal" defaultValue={current?.[key]} />
            </Field>
          ))}
        </Sheet>
      )}
    </>
  )
}

function Finances({ store }: { store: Store }) {
  const [open, setOpen] = useState(false)
  const { data, today, update } = store
  const month = today.slice(0, 7)
  const inMonth = data.transactions.filter((t) => t.date.startsWith(month))
  const spent = -inMonth.filter((t) => t.amount < 0).reduce((s, t) => s + t.amount, 0)
  const income = inMonth.filter((t) => t.amount > 0).reduce((s, t) => s + t.amount, 0)
  const byCategory = Object.entries(
    inMonth.filter((t) => t.amount < 0).reduce<Record<string, number>>((acc, t) => {
      acc[t.category] = (acc[t.category] ?? 0) - t.amount
      return acc
    }, {}),
  ).sort((a, b) => b[1] - a[1])
  const budget = data.settings.monthlyBudget
  const recent = [...data.transactions].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 10)

  const save = (f: FormData) => {
    const value = Math.abs(Number(f.get('amount')))
    update((d) => ({
      ...d,
      transactions: [
        ...d.transactions,
        {
          id: makeId(),
          date: String(f.get('date')),
          amount: f.get('type') === 'entrada' ? value : -value,
          category: String(f.get('category')).trim().toLowerCase() || 'outros',
          description: String(f.get('description')).trim(),
        },
      ],
    }))
  }

  return (
    <>
      <section className="panel">
        <h2>Este mês</h2>
        <p>
          <strong className="big">{money(spent)}</strong> <span className="muted">gastos de {money(budget)}</span>
        </p>
        <Meter value={spent} max={budget} color={spent > budget ? 'var(--danger)' : areaColor('financas')} label="Orçamento usado" />
        <span className="meta">
          {spent > budget ? `⚠ ${money(spent - budget)} acima do orçamento` : `${money(budget - spent)} disponíveis`} · entradas {money(income)}
        </span>
        {byCategory.map(([name, value]) => (
          <div key={name} className="category">
            <span>{name}</span>
            <Meter value={value} max={byCategory[0]![1]} color={areaColor('financas')} label={name} />
            <span className="num">{money(value)}</span>
          </div>
        ))}
      </section>
      <div className="title-row">
        <h2>Lançamentos</h2>
        <button className="btn" onClick={() => setOpen(true)}>Novo lançamento</button>
      </div>
      <ul className="list">
        {recent.map((t) => (
          <li key={t.id}>
            <div>
              <strong>{t.description || t.category}</strong>
              <div className="meta">{formatDay(t.date, { day: 'numeric', month: 'short' })} · {t.category}</div>
            </div>
            <span className="num">{money(t.amount)}</span>
            <ConfirmButton confirm="Excluir?" onConfirm={() => update((d) => ({ ...d, transactions: d.transactions.filter((x) => x.id !== t.id) }))}>
              Excluir
            </ConfirmButton>
          </li>
        ))}
      </ul>
      {open && (
        <Sheet title="Novo lançamento" onClose={() => setOpen(false)} onSubmit={save}>
          <div className="grid-2">
            <Field label="Tipo" htmlFor="type">
              <select id="type" name="type" defaultValue="saida"><option value="saida">Despesa</option><option value="entrada">Entrada</option></select>
            </Field>
            <Field label="Valor (R$)" htmlFor="amount"><input id="amount" name="amount" type="number" min={0.01} step={0.01} required inputMode="decimal" autoFocus /></Field>
            <Field label="Data" htmlFor="date"><input id="date" name="date" type="date" required defaultValue={today} /></Field>
            <Field label="Categoria" htmlFor="category"><input id="category" name="category" placeholder="mercado" /></Field>
          </div>
          <Field label="Descrição" htmlFor="description"><input id="description" name="description" /></Field>
        </Sheet>
      )}
    </>
  )
}
