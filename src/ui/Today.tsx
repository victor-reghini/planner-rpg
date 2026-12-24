import { areaColor } from '../domain/areas'
import { formatDay, formatDuration } from '../domain/dates'
import { planDay, type Mission } from '../domain/engine'
import { REWARD_BY_DIFFICULTY } from '../domain/game'
import type { CalEvent, Task } from '../domain/types'
import type { Store } from '../store/useStore'
import { dueSoon, money } from '../domain/finance'
import { habitAmount, HABITS } from '../domain/habits'
import { AreaTag, LoadChip, Meter } from './components'
import { addWater } from './Nutrition'
import { CheckInCard, DayRing, FocusTimer, Glass, QuickAdd, WeekStrip } from './TodayCards'

const greeting = () => {
  const h = new Date().getHours()
  return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'
}

type Row = { at: string; mission: Mission } | { at: string; event: CalEvent }

export function Today({ store, go }: { store: Store; go: () => void }) {
  const { data, today, toggleMission } = store
  const plan = planDay(store.planData, today)
  const done = plan.missions.filter((m) => m.done).length + plan.habits.filter((h) => h.done).length
  const total = plan.missions.length + plan.habits.length
  const due = dueSoon(data, today)
  // missão concluída pelo módulo só se desfaz lá, apagando o registro
  const toggle = (task: Task) => {
    if (task.link && data.completions.some((c) => c.taskId === task.id && c.date === today && c.auto)) location.hash = HABITS[task.link.kind].route
    else toggleMission(task)
  }
  const rows: Row[] = [
    ...plan.missions.map((m) => ({ at: m.start || '99', mission: m })),
    ...plan.events.map((e) => ({ at: e.start, event: e })),
  ].sort((a, b) => a.at.localeCompare(b.at))

  return (
    <>
      <div className="hero-day">
        <div>
          <h1>{greeting()}, {data.settings.name}</h1>
          <p className="muted capitalize">
            {formatDay(today)}. {plan.busyMinutes ? `${formatDuration(plan.busyMinutes)} ocupadas na agenda.` : 'Agenda livre.'}
            {plan.shortSleep && ' Você dormiu pouco, então o dia ficou mais leve.'}
          </p>
          <LoadChip load={plan.load} />
        </div>
        <DayRing done={done} total={total} />
      </div>
      <WeekStrip store={store} />
      <QuickAdd store={store} />

      {total > 0 && (
        <section className="quest-progress">
          <span>{done === total ? 'Todas as missões do dia concluídas!' : `${done} de ${total} missões`}</span>
          <Meter value={done} max={total} color="var(--gold)" label="Missões do dia" />
        </section>
      )}

      {due.length > 0 && (
        <a className="banner warn" href="#financas">
          ⚠ {due.length === 1 ? `${due[0]!.name} (${money(due[0]!.amount)}) está para vencer` : `${due.length} contas para vencer, ${money(due.reduce((s, c) => s + c.amount, 0))}`}
        </a>
      )}

      {plan.habits.length > 0 && (
        <section className="panel">
          <h2>Hábitos do dia</h2>
          {plan.habits.map(({ task, done }) => {
            const link = task.link!
            const info = HABITS[link.kind]
            const amount = habitAmount(data, link, today)
            return (
              <div key={task.id} className={`habit ${done ? 'done' : ''} ${link.kind === 'agua' ? 'water' : ''}`}>
                <button className="check" aria-pressed={done} aria-label={`Concluir ${task.title}`} onClick={() => toggle(task)}>{done ? '✓' : ''}</button>
                <div>
                  <span className="mission-title">{task.title}</span>
                  {link.kind === 'agua' ? <Glass value={amount} max={link.target} /> : <Meter value={amount} max={link.target} color={areaColor(task.area)} label={task.title} />}
                  <span className="meta">{amount.toLocaleString('pt-BR')} de {link.target.toLocaleString('pt-BR')} {info.unit}</span>
                </div>
                {link.kind === 'agua' ? (
                  <button className="btn ghost" onClick={() => addWater(store, today, 250)}>+250</button>
                ) : (
                  <a className="btn ghost" href={`#${info.route}`}>Registrar</a>
                )}
              </div>
            )
          })}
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
                onClick={() => toggle(row.mission.task)}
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
                  {row.mission.task.link && !row.mission.done && (
                    <span className="meta">
                      {habitAmount(data, row.mission.task.link, today)} de {row.mission.task.link.target} {HABITS[row.mission.task.link.kind].unit}
                    </span>
                  )}
                  {row.mission.conflict && <span className="warn-text">⚠ {row.mission.conflict}</span>}
                </span>
              </button>
              {row.mission.task.link && !row.mission.done && (
                row.mission.task.link.kind !== 'foco' && <a className="open-module" href={`#${HABITS[row.mission.task.link.kind].route}`}>Abrir {row.mission.task.link.kind === 'treino' ? 'treino' : 'biblioteca'} ›</a>
              )}
            </li>
          ),
        )}
      </ol>

      <FocusTimer store={store} />
      <CheckInCard store={store} />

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
