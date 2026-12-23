import { areaColor } from '../domain/areas'
import { formatDay, formatDuration } from '../domain/dates'
import { planDay, type Mission } from '../domain/engine'
import { REWARD_BY_DIFFICULTY } from '../domain/game'
import type { CalEvent } from '../domain/types'
import type { Store } from '../store/useStore'
import { AreaTag, LoadChip, Meter } from './components'

type Row = { at: string; mission: Mission } | { at: string; event: CalEvent }

export function Today({ store, go }: { store: Store; go: () => void }) {
  const { data, today, toggleMission } = store
  const plan = planDay(data, today)
  const done = plan.missions.filter((m) => m.done).length
  const rows: Row[] = [
    ...plan.missions.map((m) => ({ at: m.start || '99', mission: m })),
    ...plan.events.map((e) => ({ at: e.start, event: e })),
  ].sort((a, b) => a.at.localeCompare(b.at))

  return (
    <>
      <div className="title-row">
        <h1>{formatDay(today)}</h1>
        <LoadChip load={plan.load} />
      </div>
      <p className="muted">
        {plan.busyMinutes ? `${formatDuration(plan.busyMinutes)} ocupadas na agenda.` : 'Agenda livre.'}
        {plan.shortSleep && ' Você dormiu pouco, então o dia ficou mais leve.'}
      </p>

      {plan.missions.length > 0 && (
        <section className="quest-progress">
          <span>
            {done === plan.missions.length ? 'Todas as missões do dia concluídas!' : `${done} de ${plan.missions.length} missões`}
          </span>
          <Meter value={done} max={plan.missions.length} color="var(--gold)" label="Missões do dia" />
        </section>
      )}

      {data.tasks.length === 0 && (
        <div className="empty">
          <p>Cadastre um hábito ou uma tarefa para receber missões.</p>
          <button className="btn" onClick={go}>Criar primeira tarefa</button>
        </div>
      )}

      <ol className="timeline">
        {rows.map((row) =>
          'event' in row ? (
            <li key={row.event.id} className="slot">
              <time>{row.event.allDay ? 'dia' : row.at}</time>
              <div className="event">
                {row.event.title}
                {!row.event.allDay && <span className="muted"> até {row.event.end}</span>}
              </div>
            </li>
          ) : (
            <li key={row.mission.task.id} className="slot">
              <time>{row.mission.start || 'extra'}</time>
              <button
                className={`mission ${row.mission.done ? 'done' : ''}`}
                style={{ borderLeftColor: areaColor(row.mission.task.area) }}
                aria-pressed={row.mission.done}
                onClick={() => toggleMission(row.mission.task)}
              >
                <span className="check" aria-hidden="true">{row.mission.done ? '✓' : ''}</span>
                <span className="mission-body">
                  <span className="mission-title">{row.mission.task.title}</span>
                  <span className="meta">
                    <AreaTag id={row.mission.task.area} />
                    <span>{formatDuration(row.mission.task.minutes)}</span>
                    <span className="gold">+{REWARD_BY_DIFFICULTY[row.mission.task.difficulty].xp} XP</span>
                  </span>
                  <span className="meta">{row.mission.reason}</span>
                  {row.mission.conflict && <span className="warn-text">⚠ {row.mission.conflict}</span>}
                </span>
              </button>
            </li>
          ),
        )}
      </ol>

      {plan.deferred.length > 0 && (
        <details>
          <summary>Ficaram para depois ({plan.deferred.length})</summary>
          <ul className="list">
            {plan.deferred.map((d) => (
              <li key={d.task.id}>
                <div>
                  <strong>{d.task.title}</strong>
                  <div className="meta">{d.reason} · {formatDuration(d.task.minutes)}</div>
                </div>
                <button className="btn ghost" onClick={() => toggleMission(d.task)}>Fiz mesmo assim</button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  )
}
