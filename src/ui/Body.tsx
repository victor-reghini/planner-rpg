import { useState } from 'react'
import { formatDuration } from '../domain/dates'
import { latest, navyBodyFat } from '../domain/nutrition'
import type { Body as Measure, Metric } from '../domain/types'
import type { Store } from '../store/useStore'
import { DayBars, Field, last7, LineChart, PageHead, Sheet } from './components'

type Key = Exclude<keyof Measure, 'date'>

const FIELDS: [Key, string, string][] = [
  ['weight', 'Peso', 'kg'], ['bodyFat', 'Gordura corporal', '%'], ['waist', 'Cintura', 'cm'], ['chest', 'Peito', 'cm'],
  ['arm', 'Braço', 'cm'], ['thigh', 'Coxa', 'cm'], ['hip', 'Quadril', 'cm'], ['neck', 'Pescoço', 'cm'],
]

const br = (v: number) => v.toLocaleString('pt-BR', { maximumFractionDigits: 1 })
const withUnit = (v: number, unit: string) => `${br(v)}${unit === '%' ? '' : ' '}${unit}`

export function Body({ store }: { store: Store }) {
  const { data, today, update } = store
  const [shown, setShown] = useState<Key>('weight')
  const [form, setForm] = useState<'medidas' | 'dia' | null>(null)
  const { heightCm, sex } = data.settings
  const weight = latest(data.body, 'weight')
  const bmi = weight && heightCm ? weight / (heightCm / 100) ** 2 : undefined
  const navy = navyBodyFat(sex, heightCm, latest(data.body, 'neck'), latest(data.body, 'waist'), latest(data.body, 'hip'))
  const sorted = [...data.body].sort((a, b) => a.date.localeCompare(b.date))
  const series = (key: Key) => sorted.filter((b) => b[key] !== undefined).map((b) => ({ date: b.date, value: b[key]! }))
  const [, label, unit] = FIELDS.find((f) => f[0] === shown)!
  const todayMetric = data.metrics.find((m) => m.date === today)

  return (
    <>
      <PageHead title="Corpo">
        <button className="btn" onClick={() => setForm('medidas')}>Nova medição</button>
      </PageHead>

      <div className="modules">
        {FIELDS.map(([key, name, u]) => {
          const points = series(key)
          if (!points.length) return null
          const now = points.at(-1)!.value
          const delta = now - points[0]!.value
          return (
            <button key={key} className="module" aria-pressed={shown === key} onClick={() => setShown(key)}>
              <span>{name}</span>
              <strong>{withUnit(now, u)}</strong>
              <span className="meta">{points.length > 1 ? `${delta > 0 ? '+' : ''}${withUnit(delta, u)} desde o início` : 'primeiro registro'}</span>
            </button>
          )
        })}
      </div>
      {(bmi || navy) && (
        <p className="meta">
          {bmi && <span>IMC {br(bmi)}</span>}
          {navy && <span>Gordura estimada pelas medidas: {br(navy)}%</span>}
        </p>
      )}

      <LineChart title={label} points={series(shown)} format={(v) => withUnit(v, unit)} color="var(--area-6)" />
      <DayBars title="Sono" color="var(--area-6)" format={(v) => `${br(v)} h`} points={last7(today).map((date) => ({ date, value: data.metrics.find((m) => m.date === date)?.sleepHours }))} />
      <DayBars title="Passos" color="var(--area-4)" format={(v) => v.toLocaleString('pt-BR')} points={last7(today).map((date) => ({ date, value: data.metrics.find((m) => m.date === date)?.steps }))} />
      <DayBars title="Tempo de tela" color="var(--area-5)" format={formatDuration} limit={data.settings.screenLimitMinutes} limitLabel="limite" points={last7(today).map((date) => ({ date, value: data.metrics.find((m) => m.date === date)?.screenMinutes }))} />
      <button className="btn ghost" onClick={() => setForm('dia')}>Registrar sono, passos e tela</button>

      {form === 'medidas' && (
        <Sheet
          title="Nova medição"
          onClose={() => setForm(null)}
          onSubmit={(f) => {
            const date = String(f.get('date'))
            update((d) => {
              const entry: Measure = { ...d.body.find((b) => b.date === date), date }
              let filled = false
              for (const [key] of FIELDS) {
                const v = Number(f.get(key))
                if (v > 0) { entry[key] = v; filled = true }
              }
              return filled ? { ...d, body: [...d.body.filter((b) => b.date !== date), entry] } : d
            })
          }}
        >
          <p className="meta">Preencha só o que você mediu.</p>
          <Field label="Data" htmlFor="date"><input id="date" name="date" type="date" required defaultValue={today} max={today} /></Field>
          <div className="grid-2">
            {FIELDS.map(([key, name, u]) => (
              <Field key={key} label={`${name} (${u})`} htmlFor={key}><input id={key} name={key} type="number" min={0} max={500} step="any" inputMode="decimal" /></Field>
            ))}
          </div>
        </Sheet>
      )}
      {form === 'dia' && (
        <Sheet
          title="Registrar o dia"
          onClose={() => setForm(null)}
          onSubmit={(f) => {
            const date = String(f.get('date'))
            update((d) => {
              const next: Metric = { ...d.metrics.find((m) => m.date === date), date }
              for (const key of ['sleepHours', 'steps', 'screenMinutes'] as const) {
                const raw = String(f.get(key) ?? '')
                if (raw !== '') next[key] = Number(raw)
              }
              return { ...d, metrics: [...d.metrics.filter((m) => m.date !== date), next].sort((a, b) => a.date.localeCompare(b.date)) }
            })
          }}
        >
          <Field label="Data" htmlFor="date"><input id="date" name="date" type="date" required defaultValue={today} max={today} /></Field>
          <Field label="Horas de sono" htmlFor="sleepHours"><input id="sleepHours" name="sleepHours" type="number" min={0} max={24} step="any" defaultValue={todayMetric?.sleepHours} /></Field>
          <Field label="Passos" htmlFor="steps"><input id="steps" name="steps" type="number" min={0} max={200000} defaultValue={todayMetric?.steps} /></Field>
          <Field label="Tempo de tela (min)" htmlFor="screenMinutes"><input id="screenMinutes" name="screenMinutes" type="number" min={0} max={1440} defaultValue={todayMetric?.screenMinutes} /></Field>
        </Sheet>
      )}
    </>
  )
}
