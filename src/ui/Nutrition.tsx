import { useState } from 'react'
import { addDays, formatDay } from '../domain/dates'
import { FOODS, MEALS, portion, targets, totals } from '../domain/nutrition'
import type { Food, MealKind, Metric } from '../domain/types'
import { makeId, type Store } from '../store/useStore'
import { DayBars, Field, last7, Meter, PageHead, Sheet } from './components'

export function addWater(store: Store, date: string, ml: number) {
  store.update((d) => {
    const current: Metric = d.metrics.find((m) => m.date === date) ?? { date }
    const next = { ...current, waterMl: Math.max(0, (current.waterMl ?? 0) + ml) }
    return { ...d, metrics: [...d.metrics.filter((m) => m.date !== date), next].sort((a, b) => a.date.localeCompare(b.date)) }
  })
}

export function Nutrition({ store }: { store: Store }) {
  const { data, today, update } = store
  const [date, setDate] = useState(today)
  const [adding, setAdding] = useState<MealKind | null>(null)
  const meals = data.meals.filter((m) => m.date === date)
  const sum = totals(meals)
  const goal = targets(data.settings, data.body, today)
  const water = data.metrics.find((m) => m.date === date)?.waterMl ?? 0
  const yesterday = data.meals.filter((m) => m.date === addDays(date, -1))

  const macros = [
    ['Proteína', sum.protein, goal.protein],
    ['Carboidrato', sum.carbs, goal.carbs],
    ['Gordura', sum.fat, goal.fat],
  ] as const

  return (
    <>
      <PageHead title="Alimentação" />
      <div className="between">
        <button className="btn ghost" onClick={() => setDate(addDays(date, -1))} aria-label="Dia anterior">‹</button>
        <strong>{date === today ? 'Hoje' : formatDay(date, { weekday: 'short', day: 'numeric', month: 'short' })}</strong>
        <button className="btn ghost" disabled={date >= today} onClick={() => setDate(addDays(date, 1))} aria-label="Próximo dia">›</button>
      </div>

      <section className="panel">
        <p><strong className="big">{Math.round(sum.kcal)}</strong> <span className="muted">de {goal.kcal} kcal</span></p>
        <Meter value={sum.kcal} max={goal.kcal} color={sum.kcal > goal.kcal * 1.1 ? 'var(--danger)' : 'var(--area-6)'} label="Calorias" />
        {macros.map(([name, value, max]) => (
          <div key={name} className="category">
            <span>{name}</span>
            <Meter value={value} max={max} color="var(--area-6)" label={name} />
            <span className="num">{Math.round(value)}/{max} g</span>
          </div>
        ))}
        {!goal.estimated && <span className="meta">Meta genérica. Preencha altura e ano de nascimento em Herói e registre o peso em Corpo para calcular a sua.</span>}
      </section>

      <section className="panel">
        <h2>Água</h2>
        <Meter value={water} max={data.settings.waterTargetMl} color="var(--area-1)" label="Água" />
        <span>{water} de {data.settings.waterTargetMl} ml</span>
        <div className="row">
          {[200, 300, 500].map((ml) => <button key={ml} className="btn ghost" onClick={() => addWater(store, date, ml)}>+{ml} ml</button>)}
          <button className="btn ghost" disabled={!water} onClick={() => addWater(store, date, -200)}>−200 ml</button>
        </div>
      </section>

      {(Object.entries(MEALS) as [MealKind, string][]).map(([kind, name]) => {
        const items = meals.filter((m) => m.meal === kind)
        return (
          <section key={kind} className="panel">
            <div className="title-row">
              <h2>{name}</h2>
              <button className="btn ghost" onClick={() => setAdding(kind)}>Adicionar</button>
            </div>
            {items.map((m) => (
              <div key={m.id} className="between">
                <span>{m.name}<span className="meta">{m.grams ? `${m.grams} g · ` : ''}{m.kcal} kcal · P {m.protein} · C {m.carbs} · G {m.fat}</span></span>
                <button className="btn ghost" aria-label={`Remover ${m.name}`} onClick={() => update((d) => ({ ...d, meals: d.meals.filter((x) => x.id !== m.id) }))}>×</button>
              </div>
            ))}
          </section>
        )
      })}
      {meals.length === 0 && yesterday.length > 0 && (
        <button className="btn ghost" onClick={() => update((d) => ({ ...d, meals: [...d.meals, ...yesterday.map((m) => ({ ...m, id: makeId(), date }))] }))}>
          Repetir refeições do dia anterior
        </button>
      )}

      <Shopping store={store} />

      <DayBars title="Calorias" color="var(--area-6)" format={(v) => `${Math.round(v)} kcal`} limit={goal.kcal} limitLabel="meta"
        points={last7(today).map((d) => ({ date: d, value: totals(data.meals.filter((m) => m.date === d)).kcal || undefined }))} />
      <p className="meta">Valores nutricionais e metas são estimativas e não substituem orientação de nutricionista.</p>

      {adding && <FoodSheet store={store} date={date} meal={adding} onClose={() => setAdding(null)} />}
    </>
  )
}

function FoodSheet({ store, date, meal, onClose }: { store: Store; date: string; meal: MealKind; onClose: () => void }) {
  const { data, update } = store
  const all = [...data.foods, ...FOODS]
  const [name, setName] = useState('')
  const [grams, setGrams] = useState('100')
  const food = all.find((f) => f.name.toLowerCase() === name.trim().toLowerCase())
  const preview = food && portion(food, Number(grams))
  const unknown = name.trim().length > 2 && !food && !all.some((f) => f.name.toLowerCase().includes(name.trim().toLowerCase()))

  const save = (f: FormData) => {
    let chosen = food
    let custom: Food | undefined
    if (!chosen) {
      const n = (k: string) => Number(f.get(k)) || 0
      custom = { id: makeId(), name: name.trim(), kcal: n('kcal'), protein: n('protein'), carbs: n('carbs'), fat: n('fat') }
      chosen = custom
    }
    const entry = { id: makeId(), date, meal, ...portion(chosen, Number(grams)) }
    update((d) => ({ ...d, foods: custom ? [custom, ...d.foods] : d.foods, meals: [...d.meals, entry] }))
  }

  return (
    <Sheet title={`Adicionar em ${MEALS[meal].toLowerCase()}`} onClose={onClose} onSubmit={save} submit="Adicionar">
      <Field label="Alimento" htmlFor="food">
        <input id="food" list="foods" required autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Digite para buscar" />
      </Field>
      <datalist id="foods">{all.map((f) => <option key={f.id} value={f.name} />)}</datalist>
      <Field label="Quantidade (g ou ml)" htmlFor="grams">
        <input id="grams" type="number" min={1} max={5000} required inputMode="decimal" value={grams} onChange={(e) => setGrams(e.target.value)} />
      </Field>
      {preview && <p className="meta">{preview.kcal} kcal · proteína {preview.protein} g · carboidrato {preview.carbs} g · gordura {preview.fat} g</p>}
      {!food && name.trim() !== '' && (
        <>
          <p className="meta">{unknown ? 'Alimento novo.' : 'Escolha da lista ou cadastre um novo.'} Informe os valores por 100 g (no rótulo):</p>
          <div className="grid-2">
            <Field label="Calorias" htmlFor="kcal"><input id="kcal" name="kcal" type="number" min={0} max={900} step="any" required /></Field>
            <Field label="Proteína (g)" htmlFor="protein"><input id="protein" name="protein" type="number" min={0} max={100} step="any" /></Field>
            <Field label="Carboidrato (g)" htmlFor="carbs"><input id="carbs" name="carbs" type="number" min={0} max={100} step="any" /></Field>
            <Field label="Gordura (g)" htmlFor="fat"><input id="fat" name="fat" type="number" min={0} max={100} step="any" /></Field>
          </div>
        </>
      )}
    </Sheet>
  )
}

function Shopping({ store }: { store: Store }) {
  const { data, update } = store
  const [name, setName] = useState('')
  return (
    <section className="panel">
      <h2>Lista de compras</h2>
      <form
        className="row nowrap"
        onSubmit={(e) => {
          e.preventDefault()
          const item = name.trim()
          if (item) update((d) => ({ ...d, shopping: [...d.shopping, { id: makeId(), name: item, done: false }] }))
          setName('')
        }}
      >
        <input id="shopping" aria-label="Item da lista de compras" placeholder="Adicionar item" value={name} onChange={(e) => setName(e.target.value)} />
        <button className="btn ghost" type="submit">Incluir</button>
      </form>
      {data.shopping.map((s) => (
        <label key={s.id} className={`inline ${s.done ? 'bought' : ''}`}>
          <input type="checkbox" checked={s.done} onChange={() => update((d) => ({ ...d, shopping: d.shopping.map((x) => (x.id === s.id ? { ...x, done: !x.done } : x)) }))} />
          {s.name}
        </label>
      ))}
      {data.shopping.some((s) => s.done) && <button className="btn ghost" onClick={() => update((d) => ({ ...d, shopping: d.shopping.filter((s) => !s.done) }))}>Limpar comprados</button>}
    </section>
  )
}
