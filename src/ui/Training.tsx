import { useEffect, useState } from 'react'
import { formatDay, formatDuration } from '../domain/dates'
import { EXERCISES, exerciseFromRoutine, lastExercise, MODALITIES, pace, parseRoutineLines, records, routineToText, volume } from '../domain/training'
import type { Modality, Routine, Session, SetEntry } from '../domain/types'
import { makeId, type Store } from '../store/useStore'
import { ConfirmButton, DayBars, Field, last7, PageHead, Segmented, Sheet } from './components'

const ModalitySelect = ({ value }: { value: Modality }) => (
  <select id="modality" name="modality" defaultValue={value}>
    {Object.entries(MODALITIES).map(([id, m]) => <option key={id} value={id}>{m.name}</option>)}
  </select>
)

export function Training({ store }: { store: Store }) {
  const { data, today, update } = store
  const [view, setView] = useState<'fichas' | 'historico' | 'recordes'>('fichas')
  const [logging, setLogging] = useState(false)
  const [editing, setEditing] = useState<Routine | 'new' | null>(null)

  if (data.session) return <LiveSession store={store} session={data.session} />

  const start = (r: Routine) =>
    update((d) => ({
      ...d,
      session: {
        id: makeId(), date: today, modality: r.modality, title: r.name, minutes: 0, startedAt: Date.now(), notes: r.notes,
        exercises: r.exercises.map((e) => exerciseFromRoutine(d.workouts, e)),
      },
    }))

  const best = records(data.workouts)
  const history = [...data.workouts].sort((a, b) => b.date.localeCompare(a.date))

  return (
    <>
      <PageHead title="Treino">
        <button className="btn" onClick={() => setLogging(true)}>Registrar treino</button>
      </PageHead>
      <DayBars title="Minutos de treino" color="var(--area-4)" format={formatDuration} points={last7(today).map((date) => ({ date, value: data.workouts.filter((w) => w.date === date).reduce((s, w) => s + w.minutes, 0) }))} />
      <Segmented value={view} onChange={setView} options={[['fichas', 'Fichas'], ['historico', 'Histórico'], ['recordes', 'Recordes']]} />

      {view === 'fichas' && (
        <>
          <ul className="list cards">
            {data.routines.map((r) => (
              <li key={r.id}>
                <strong>{r.name}</strong>
                <span className="meta">{MODALITIES[r.modality].name}{r.exercises.length ? ` · ${r.exercises.length} exercícios` : ''}</span>
                {r.notes && <span className="meta">{r.notes}</span>}
                {r.exercises.length > 0 && <span className="meta">{r.exercises.map((e) => e.name).join(', ')}</span>}
                <div className="row">
                  <button className="btn" onClick={() => start(r)}>Começar</button>
                  <button className="btn ghost" onClick={() => setEditing(r)}>Editar</button>
                </div>
              </li>
            ))}
          </ul>
          <button className="btn ghost" onClick={() => setEditing('new')}>Nova ficha</button>
        </>
      )}

      {view === 'historico' &&
        (history.length === 0 ? (
          <p className="empty">Nenhum treino registrado ainda.</p>
        ) : (
          <ul className="list">
            {history.slice(0, 30).map((w) => (
              <li key={w.id}>
                <div>
                  <strong>{w.title}</strong>
                  <div className="meta">
                    {formatDay(w.date, { weekday: 'short', day: 'numeric', month: 'short' })} · {formatDuration(w.minutes)}
                    {w.distanceKm ? ` · ${w.distanceKm.toLocaleString('pt-BR')} km · ${pace(w.minutes, w.distanceKm)}` : ''}
                    {volume(w) ? ` · ${Math.round(volume(w)).toLocaleString('pt-BR')} kg levantados` : ''}
                  </div>
                </div>
                <ConfirmButton confirm="Excluir?" onConfirm={() => update((d) => ({ ...d, workouts: d.workouts.filter((x) => x.id !== w.id) }))}>Excluir</ConfirmButton>
              </li>
            ))}
          </ul>
        ))}

      {view === 'recordes' && (
        <>
          <section className="panel">
            <h2>Corrida</h2>
            <p>Maior distância: <strong>{best.longestRun ? `${best.longestRun.toLocaleString('pt-BR')} km` : 'sem corridas'}</strong></p>
            {best.bestPace && <p>Melhor ritmo: <strong>{pace(best.bestPace.minutes, best.bestPace.distanceKm!)}</strong></p>}
          </section>
          <section className="panel">
            <h2>Cargas</h2>
            {best.lifts.length === 0 && <p className="meta">Registre cargas num treino de musculação para ver os recordes.</p>}
            {best.lifts.map(([name, r]) => (
              <div key={name} className="between">
                <span>{name}</span>
                <span className="num">{r.load} kg <span className="meta">1RM est. {Math.round(r.rm)} kg</span></span>
              </div>
            ))}
          </section>
        </>
      )}

      {logging && (
        <Sheet
          title="Registrar treino"
          onClose={() => setLogging(false)}
          onSubmit={(f) => {
            const modality = f.get('modality') as Modality
            update((d) => ({
              ...d,
              workouts: [...d.workouts, {
                id: makeId(), modality, date: String(f.get('date')), minutes: Number(f.get('minutes')),
                title: String(f.get('title')).trim() || MODALITIES[modality].name,
                distanceKm: Number(f.get('km')) || undefined,
              }],
            }))
          }}
        >
          <div className="grid-2">
            <Field label="Modalidade" htmlFor="modality"><ModalitySelect value="corrida" /></Field>
            <Field label="Data" htmlFor="date"><input id="date" name="date" type="date" required defaultValue={today} max={today} /></Field>
            <Field label="Duração (min)" htmlFor="minutes"><input id="minutes" name="minutes" type="number" min={1} max={1440} required inputMode="numeric" /></Field>
            <Field label="Distância (km)" htmlFor="km"><input id="km" name="km" type="number" min={0} step="any" inputMode="decimal" /></Field>
          </div>
          <Field label="Nome (opcional)" htmlFor="title"><input id="title" name="title" /></Field>
        </Sheet>
      )}

      {editing && (
        <Sheet
          title={editing === 'new' ? 'Nova ficha' : 'Editar ficha'}
          onClose={() => setEditing(null)}
          onSubmit={(f) => {
            const next: Routine = {
              id: editing === 'new' ? makeId() : editing.id,
              name: String(f.get('name')).trim(),
              modality: f.get('modality') as Modality,
              notes: String(f.get('notes')).trim() || undefined,
              exercises: parseRoutineLines(String(f.get('exercises'))),
            }
            update((d) => ({ ...d, routines: editing === 'new' ? [...d.routines, next] : d.routines.map((r) => (r.id === next.id ? next : r)) }))
          }}
        >
          <Field label="Nome" htmlFor="name"><input id="name" name="name" required defaultValue={editing === 'new' ? '' : editing.name} /></Field>
          <Field label="Modalidade" htmlFor="modality"><ModalitySelect value={editing === 'new' ? 'musculacao' : editing.modality} /></Field>
          <Field label="Exercícios, um por linha (ex.: Supino reto 4x10 40kg)" htmlFor="exercises">
            <textarea id="exercises" name="exercises" rows={6} defaultValue={editing === 'new' ? '' : routineToText(editing)} />
          </Field>
          <details>
            <summary>Ver exercícios por grupo muscular</summary>
            {Object.entries(EXERCISES).map(([group, list]) => <p key={group} className="meta"><strong>{group}:</strong> {list.join(', ')}</p>)}
          </details>
          <Field label="Observações" htmlFor="notes"><input id="notes" name="notes" defaultValue={editing === 'new' ? '' : editing.notes} /></Field>
          {editing !== 'new' && (
            <ConfirmButton confirm="Excluir ficha?" onConfirm={() => { update((d) => ({ ...d, routines: d.routines.filter((r) => r.id !== editing.id) })); setEditing(null) }}>Excluir ficha</ConfirmButton>
          )}
        </Sheet>
      )}
    </>
  )
}

const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`

function LiveSession({ store, session }: { store: Store; session: Session }) {
  const { data, update } = store
  const [now, setNow] = useState(Date.now())
  const [rest, setRest] = useState(0) // instante em que o descanso termina
  const [km, setKm] = useState('')
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])

  const elapsed = Math.max(0, Math.round((now - session.startedAt) / 1000))
  const resting = Math.max(0, Math.ceil((rest - now) / 1000))
  const patch = (next: Partial<Session>) => update((d) => (d.session ? { ...d, session: { ...d.session, ...next } } : d))
  const setSets = (i: number, sets: SetEntry[]) => patch({ exercises: session.exercises!.map((e, k) => (k === i ? { ...e, sets } : e)) })

  const finish = () =>
    update((d) => {
      const { startedAt, ...workout } = session
      // com séries marcadas, só elas entram no histórico
      const marked = (workout.exercises ?? []).some((e) => e.sets.some((s) => s.done))
      const exercises = workout.exercises
        ?.map((e) => ({ ...e, sets: marked ? e.sets.filter((s) => s.done) : e.sets }))
        .filter((e) => e.sets.length)
      return {
        ...d,
        session: null,
        workouts: [...d.workouts, { ...workout, exercises, distanceKm: Number(km) || undefined, minutes: Math.max(1, Math.round((Date.now() - startedAt) / 60000)) }],
      }
    })

  return (
    <>
      <div className="title-row">
        <h1>{session.title}</h1>
        <span className="timer">{clock(elapsed)}</span>
      </div>
      {session.notes && <p className="muted">{session.notes}</p>}
      <div className="row">
        {[60, 90, 120].map((s) => <button key={s} className="btn ghost" onClick={() => setRest(Date.now() + s * 1000)}>Descansar {s}s</button>)}
      </div>
      {rest > 0 && <p className="banner" role="status">{resting ? `Descanso: ${clock(resting)}` : 'Descanso terminado. Próxima série!'}</p>}

      {session.exercises?.map((e, i) => {
        const last = lastExercise(data.workouts, e.name)
        return (
          <section key={e.name + i} className="panel">
            <h2>{e.name}</h2>
            {last && <span className="meta">Última vez: {last.sets.map((s) => `${s.reps}×${s.load}kg`).join(', ')}</span>}
            {e.sets.map((s, k) => {
              const edit = (next: Partial<SetEntry>) => setSets(i, e.sets.map((x, j) => (j === k ? { ...x, ...next } : x)))
              return (
                <div key={k} className={`set ${s.done ? 'done' : ''}`}>
                  <span>{k + 1}</span>
                  <input type="number" min={0} inputMode="numeric" aria-label={`Repetições, série ${k + 1} de ${e.name}`} value={s.reps} onChange={(ev) => edit({ reps: Number(ev.target.value) })} />
                  <span className="meta">reps</span>
                  <input type="number" min={0} step="any" inputMode="decimal" aria-label={`Carga, série ${k + 1} de ${e.name}`} value={s.load} onChange={(ev) => edit({ load: Number(ev.target.value) })} />
                  <span className="meta">kg</span>
                  <button className="btn ghost" aria-pressed={!!s.done} onClick={() => { edit({ done: !s.done }); if (!s.done) setRest(Date.now() + 90_000) }}>{s.done ? '✓' : 'Feita'}</button>
                </div>
              )
            })}
            <button className="btn ghost" onClick={() => setSets(i, [...e.sets, { reps: e.sets.at(-1)?.reps ?? 10, load: e.sets.at(-1)?.load ?? 0 }])}>Adicionar série</button>
          </section>
        )
      })}

      {MODALITIES[session.modality].distance && (
        <Field label="Distância (km)" htmlFor="km"><input id="km" type="number" min={0} step="any" inputMode="decimal" value={km} onChange={(e) => setKm(e.target.value)} /></Field>
      )}
      <div className="row">
        <button className="btn" onClick={finish}>Finalizar treino</button>
        <ConfirmButton confirm="Descartar?" onConfirm={() => update((d) => ({ ...d, session: null }))}>Descartar</ConfirmButton>
      </div>
    </>
  )
}
