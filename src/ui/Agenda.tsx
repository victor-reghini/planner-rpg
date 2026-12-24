import { useState, type ChangeEvent } from 'react'
import { addDays, formatDay, formatDuration, weekday } from '../domain/dates'
import { planAhead } from '../domain/engine'
import { commitments, money } from '../domain/finance'
import { parseIcs } from '../domain/ics'
import type { Calendar } from '../cloud/useCalendar'
import { Calendars } from './Calendars'
import { makeId, type Store } from '../store/useStore'
import { ConfirmButton, Field, LoadChip, Meter, Sheet } from './components'

export function Agenda({ store, calendar }: { store: Store; calendar: Calendar }) {
  const { data, today, update } = store
  const [open, setOpen] = useState(today)
  const [adding, setAdding] = useState(false)
  const [message, setMessage] = useState('')
  const plans = planAhead(store.planData, today, 7)

  const importFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.target
    const file = input.files?.[0]
    if (!file) return
    const events = parseIcs(await file.text(), addDays(today, -7), addDays(today, 90))
    if (events.length) {
      update((d) => ({ ...d, events: [...d.events.filter((x) => x.source !== 'ics'), ...events] }))
      setMessage(`${events.length} compromissos importados para os próximos 90 dias.`)
    } else setMessage('Nenhum compromisso encontrado. Confira se o arquivo é um .ics com eventos futuros.')
    input.value = ''
  }

  const save = (f: FormData) => {
    const date = String(f.get('date'))
    const start = String(f.get('start'))
    const end = String(f.get('end'))
    update((d) => ({
      ...d,
      events: [
        ...d.events,
        {
          id: makeId(),
          title: String(f.get('title')).trim(),
          date,
          start,
          end: end > start ? end : '23:59',
          weekdays: f.get('repeat') ? [weekday(date)] : undefined,
          source: 'manual',
        },
      ],
    }))
  }

  return (
    <>
      <div className="title-row">
        <h1>Próximos 7 dias</h1>
        <button className="btn" onClick={() => setAdding(true)}>Novo compromisso</button>
      </div>

      <ul className="list cards">
        {plans.map((p) => (
          <li key={p.date} className="day">
            <button className="row-button" aria-expanded={open === p.date} onClick={() => setOpen(open === p.date ? '' : p.date)}>
              <span className="day-head">
                <strong>{p.date === today ? 'Hoje' : formatDay(p.date, { weekday: 'long', day: 'numeric' })}</strong>
                <LoadChip load={p.load} />
              </span>
              <Meter value={p.busyMinutes} max={600} label="Tempo ocupado" />
              <span className="meta">
                {p.busyMinutes ? `${formatDuration(p.busyMinutes)} na agenda` : 'Agenda livre'} · {p.missions.length} {p.missions.length === 1 ? 'missão prevista' : 'missões previstas'}
              </span>
            </button>
            {open === p.date && (
              <ul className="day-detail">
                {p.events.map((e) => (
                  <li key={e.id}>
                    <span><time>{e.allDay ? 'dia todo' : `${e.start}–${e.end}`}</time> {e.title}</span>
                    {e.source === 'google' ? (
                      <span className="meta">Google</span>
                    ) : (
                      <ConfirmButton
                        confirm={e.weekdays ? 'Excluir série?' : 'Excluir?'}
                        onConfirm={() => update((d) => ({ ...d, events: d.events.filter((x) => x.id !== e.id) }))}
                      >
                        Excluir
                      </ConfirmButton>
                    )}
                  </li>
                ))}
                {commitments(data, p.date.slice(0, 7)).filter((c) => c.due === p.date && !c.paid).map((c) => (
                  <li key={c.key} className="warn-text"><span>Vence: {c.name}, {money(c.amount)}</span></li>
                ))}
                {p.missions.map((m) => (
                  <li key={m.task.id} className="planned">
                    <span><time>{m.start || 'extra'}</time> Missão: {m.task.title}</span>
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>

      <Calendars store={store} calendar={calendar} />

      <section className="panel">
        <h2>Importar um arquivo</h2>
        <p className="muted">
          Exporte o calendário em formato .ics (no Google Agenda pelo computador: Configurações → Importar e exportar) e escolha o arquivo.
          Importar de novo substitui a importação anterior.
        </p>
        <input id="ics" type="file" accept=".ics,text/calendar" onChange={importFile} aria-label="Arquivo .ics" />
        {message && <p role="status">{message}</p>}
      </section>

      {adding && (
        <Sheet title="Novo compromisso" onClose={() => setAdding(false)} onSubmit={save}>
          <Field label="Nome" htmlFor="title"><input id="title" name="title" required autoFocus /></Field>
          <div className="grid-2">
            <Field label="Data" htmlFor="date"><input id="date" name="date" type="date" required defaultValue={today} /></Field>
            <Field label="Início" htmlFor="start"><input id="start" name="start" type="time" required defaultValue="09:00" /></Field>
            <Field label="Fim" htmlFor="end"><input id="end" name="end" type="time" required defaultValue="10:00" /></Field>
          </div>
          <label className="inline"><input type="checkbox" name="repeat" /> Repetir toda semana</label>
        </Sheet>
      )}
    </>
  )
}
