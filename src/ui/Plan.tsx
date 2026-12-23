import { useState } from 'react'
import { AREAS } from '../domain/areas'
import { addDays, diffDays, formatDay, formatDuration } from '../domain/dates'
import { goalLag } from '../domain/engine'
import { bodyKey, GOAL_METRICS, goalRatio, goalValue, isBodyMetric, metricOf } from '../domain/goals'
import { HABITS, isPassive } from '../domain/habits'
import { latest } from '../domain/nutrition'
import { applyPlan, PLANS } from '../domain/plans'
import { MODALITIES } from '../domain/training'
import type { AreaId, Difficulty, Goal, GoalMetric, HabitKind, Modality, Period, Recurrence, Task } from '../domain/types'
import { makeId, type Store } from '../store/useStore'
import { Challenges } from './Challenges'
import { AreaSelect, AreaTag, ConfirmButton, Field, Meter, Sheet } from './components'

const WEEK = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S']
const DAY_NAMES = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']

export const describeRecurrence = (r: Recurrence): string => {
  if (r.kind === 'diaria') return 'Todo dia'
  if (r.kind === 'dias') return r.weekdays.map((d) => DAY_NAMES[d]!.slice(0, 3)).join(', ')
  if (r.kind === 'semanal') return `${r.times}x por semana`
  return r.due ? `Até ${formatDay(r.due, { day: 'numeric', month: 'short' })}` : 'Uma vez'
}

export function Plan({ store }: { store: Store }) {
  const [view, setView] = useState<'tarefas' | 'objetivos' | 'planos' | 'desafios'>('tarefas')
  const [task, setTask] = useState<Task | 'new' | null>(null)
  const [goal, setGoal] = useState<Goal | 'new' | null>(null)
  const { data, today, update } = store

  return (
    <>
      <div className="title-row">
        <h1>Plano</h1>
        {(view === 'tarefas' || view === 'objetivos') && (
          <button className="btn" onClick={() => (view === 'tarefas' ? setTask('new') : setGoal('new'))}>
            {view === 'tarefas' ? 'Nova tarefa' : 'Novo objetivo'}
          </button>
        )}
      </div>
      <div className="segmented">
        <button aria-pressed={view === 'tarefas'} onClick={() => setView('tarefas')}>Tarefas e hábitos</button>
        <button aria-pressed={view === 'objetivos'} onClick={() => setView('objetivos')}>Objetivos</button>
        <button aria-pressed={view === 'planos'} onClick={() => setView('planos')}>Planos</button>
        <button aria-pressed={view === 'desafios'} onClick={() => setView('desafios')}>Desafios</button>
      </div>

      {view === 'tarefas' &&
        (data.tasks.length === 0 ? (
          <p className="empty">Nenhuma tarefa ainda. Comece por um hábito pequeno.</p>
        ) : (
          AREAS.filter((a) => data.tasks.some((t) => t.area === a.id)).map((a) => (
            <section key={a.id}>
              <h2><AreaTag id={a.id} /></h2>
              <ul className="list">
                {data.tasks
                  .filter((t) => t.area === a.id)
                  .map((t) => (
                    <li key={t.id}>
                      <button className="row-button" onClick={() => setTask(t)}>
                        <strong>{t.title}</strong>
                        <span className="meta">
                          {describeRecurrence(t.recurrence)} · {isPassive(t) ? 'ao longo do dia' : formatDuration(t.minutes)}
                          {t.link && ` · ligada: ${HABITS[t.link.kind].name.toLowerCase()}`}
                          {t.fixedTime && ` · às ${t.fixedTime}`}
                          {t.recurrence.kind === 'unica' && data.completions.some((c) => c.taskId === t.id) && ' · feita'}
                        </span>
                      </button>
                      <ConfirmButton confirm="Excluir?" onConfirm={() => update((d) => ({ ...d, tasks: d.tasks.filter((x) => x.id !== t.id) }))}>
                        Excluir
                      </ConfirmButton>
                    </li>
                  ))}
              </ul>
            </section>
          ))
        ))}

      {view === 'objetivos' &&
        (data.goals.length === 0 ? (
          <p className="empty">Nenhum objetivo ainda. Objetivos atrasados ganham prioridade nas missões.</p>
        ) : (
          <ul className="list cards">
            {data.goals.map((g) => {
              const progress = goalValue(g, data)
              const ratio = goalRatio(g, progress)
              const body = isBodyMetric(metricOf(g))
              const late = goalLag(g, data, data.completions, today) > 0.1
              const left = diffDays(today, g.deadline)
              return (
                <li key={g.id}>
                  <button className="row-button" onClick={() => setGoal(g)}>
                    <AreaTag id={g.area} />
                    <strong>{g.title}</strong>
                    <Meter value={ratio * 100} max={100} label={g.title} />
                    <span className="meta">
                      {body ? `${progress.toLocaleString('pt-BR')} ${g.unit}, meta ${g.target.toLocaleString('pt-BR')} ${g.unit}` : `${progress.toLocaleString('pt-BR')} de ${g.target.toLocaleString('pt-BR')} ${g.unit}`} ·{' '}
                      {ratio >= 1 ? '★ Concluído' : left < 0 ? '⚠ Prazo encerrado' : late ? `⚠ Atrasado, faltam ${left} dias` : `No ritmo, faltam ${left} dias`}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        ))}

      {view === 'planos' && (
        <ul className="list cards">
          {PLANS.map((plan) => {
            const preview = plan.build(data, today)
            const titles = new Set(data.tasks.map((t) => t.title.toLowerCase()))
            const added = preview.tasks.every((t) => titles.has(t.title.toLowerCase()))
            return (
              <li key={plan.id}>
                <strong>{plan.name}</strong>
                <span>{plan.description}</span>
                <span className="meta">Cria: {preview.tasks.map((t) => t.title).join(', ')}{preview.goal ? `. Objetivo: ${preview.goal.title}` : ''}</span>
                {plan.id === 'emagrecer' && !preview.goal && <span className="meta">Registre seu peso em Corpo antes para criar o objetivo.</span>}
                <button className="btn" disabled={added} onClick={() => update((d) => applyPlan(d, plan, today, makeId))}>{added ? 'Já no seu plano' : 'Adotar plano'}</button>
              </li>
            )
          })}
        </ul>
      )}

      {view === 'desafios' && <Challenges store={store} />}

      {task && <TaskSheet store={store} task={task === 'new' ? null : task} onClose={() => setTask(null)} />}
      {goal && <GoalSheet store={store} goal={goal === 'new' ? null : goal} onClose={() => setGoal(null)} />}
    </>
  )
}

function TaskSheet({ store, task, onClose }: { store: Store; task: Task | null; onClose: () => void }) {
  const { data, today, update } = store
  const rec = task?.recurrence
  const [kind, setKind] = useState<Recurrence['kind']>(rec?.kind ?? 'diaria')
  const [habit, setHabit] = useState<HabitKind | ''>(task?.link?.kind ?? '')

  const save = (f: FormData) => {
    const text = (k: string) => String(f.get(k) ?? '').trim()
    const weekdays = f.getAll('weekdays').map(Number)
    const recurrence: Recurrence =
      kind === 'diaria' ? { kind }
      : kind === 'dias' ? { kind, weekdays: weekdays.length ? weekdays : [1] }
      : kind === 'semanal' ? { kind, times: Number(f.get('times')) }
      : { kind, due: text('due') || undefined }
    const next: Task = {
      id: task?.id ?? makeId(),
      createdAt: task?.createdAt ?? today,
      title: text('title'),
      area: text('area') as AreaId,
      goalId: text('goalId') || undefined,
      minutes: Number(f.get('minutes')),
      difficulty: text('difficulty') as Difficulty,
      priority: Number(f.get('priority')) as Task['priority'],
      period: text('period') as Period,
      fixedTime: text('fixedTime') || undefined,
      recurrence,
      link: habit
        ? { kind: habit, target: Number(f.get('habitTarget')), modality: habit === 'treino' ? (text('habitModality') as Modality) || undefined : undefined }
        : undefined,
    }
    update((d) => ({ ...d, tasks: task ? d.tasks.map((t) => (t.id === task.id ? next : t)) : [...d.tasks, next] }))
  }

  return (
    <Sheet title={task ? 'Editar tarefa' : 'Nova tarefa'} onClose={onClose} onSubmit={save}>
      <Field label="Nome" htmlFor="title">
        <input id="title" name="title" required pattern=".*\S.*" defaultValue={task?.title} autoFocus />
      </Field>
      <div className="grid-2">
        <Field label="Área" htmlFor="area"><AreaSelect name="area" value={task?.area ?? 'estudos'} /></Field>
        <Field label="Objetivo" htmlFor="goalId">
          <select id="goalId" name="goalId" defaultValue={task?.goalId ?? ''}>
            <option value="">Nenhum</option>
            {data.goals.map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}
          </select>
        </Field>
        <Field label="Repetição" htmlFor="kind">
          <select id="kind" value={kind} onChange={(e) => setKind(e.target.value as Recurrence['kind'])}>
            <option value="diaria">Todo dia</option>
            <option value="dias">Dias da semana</option>
            <option value="semanal">Vezes por semana</option>
            <option value="unica">Uma vez</option>
          </select>
        </Field>
        {kind === 'semanal' && (
          <Field label="Quantas vezes" htmlFor="times">
            <input id="times" name="times" type="number" min={1} max={7} required defaultValue={rec?.kind === 'semanal' ? rec.times : 3} />
          </Field>
        )}
        {kind === 'unica' && (
          <Field label="Prazo (opcional)" htmlFor="due">
            <input id="due" name="due" type="date" defaultValue={rec?.kind === 'unica' ? rec.due : addDays(today, 7)} />
          </Field>
        )}
      </div>
      <Field label="Ligar a um módulo (conclui sozinha)" htmlFor="habit">
        <select id="habit" value={habit} onChange={(e) => setHabit(e.target.value as HabitKind | '')}>
          <option value="">Não ligar</option>
          {Object.entries(HABITS).map(([id, h]) => <option key={id} value={id}>{h.name}</option>)}
        </select>
      </Field>
      {habit && (
        <div className="grid-2">
          <Field label={`Meta do dia (${HABITS[habit].unit})`} htmlFor="habitTarget">
            <input key={habit} id="habitTarget" name="habitTarget" type="number" min={1} step="any" required defaultValue={task?.link?.kind === habit ? task.link.target : HABITS[habit].target} />
          </Field>
          {habit === 'treino' && (
            <Field label="Modalidade" htmlFor="habitModality">
              <select id="habitModality" name="habitModality" defaultValue={task?.link?.modality ?? ''}>
                <option value="">Qualquer</option>
                {Object.entries(MODALITIES).map(([id, m]) => <option key={id} value={id}>{m.name}</option>)}
              </select>
            </Field>
          )}
        </div>
      )}
      {kind === 'dias' && (
        <fieldset className="weekdays">
          <legend>Em quais dias</legend>
          {WEEK.map((label, i) => (
            <label key={i} title={DAY_NAMES[i]}>
              <input type="checkbox" name="weekdays" value={i} aria-label={DAY_NAMES[i]} defaultChecked={rec?.kind === 'dias' && rec.weekdays.includes(i)} />
              <span>{label}</span>
            </label>
          ))}
        </fieldset>
      )}
      <div className="grid-2">
        <Field label="Duração (min)" htmlFor="minutes">
          <input id="minutes" name="minutes" type="number" min={5} max={600} step={5} required defaultValue={task?.minutes ?? 30} />
        </Field>
        <Field label="Dificuldade" htmlFor="difficulty">
          <select id="difficulty" name="difficulty" defaultValue={task?.difficulty ?? 'media'}>
            <option value="facil">Fácil (10 XP)</option>
            <option value="media">Média (20 XP)</option>
            <option value="dificil">Difícil (35 XP)</option>
          </select>
        </Field>
        <Field label="Prioridade" htmlFor="priority">
          <select id="priority" name="priority" defaultValue={task?.priority ?? 2}>
            <option value={1}>Baixa</option>
            <option value={2}>Normal</option>
            <option value={3}>Alta</option>
          </select>
        </Field>
        <Field label="Período preferido" htmlFor="period">
          <select id="period" name="period" defaultValue={task?.period ?? 'qualquer'}>
            <option value="qualquer">Qualquer</option>
            <option value="manha">Manhã</option>
            <option value="tarde">Tarde</option>
            <option value="noite">Noite</option>
          </select>
        </Field>
        <Field label="Horário marcado (opcional)" htmlFor="fixedTime">
          <input id="fixedTime" name="fixedTime" type="time" defaultValue={task?.fixedTime} />
        </Field>
      </div>
    </Sheet>
  )
}

function GoalSheet({ store, goal, onClose }: { store: Store; goal: Goal | null; onClose: () => void }) {
  const { data, today, update } = store
  const [metric, setMetric] = useState<GoalMetric>(goal ? metricOf(goal) : 'tarefas')

  const save = (f: FormData) => {
    const text = (k: string) => String(f.get(k) ?? '').trim()
    const next: Goal = {
      id: goal?.id ?? makeId(),
      createdAt: goal?.createdAt ?? today,
      title: text('title'),
      area: text('area') as AreaId,
      target: Number(f.get('target')),
      unit: text('unit') || GOAL_METRICS[metric].unit,
      deadline: text('deadline'),
      metric,
      start: isBodyMetric(metric) ? (goal?.metric === metric ? goal.start : latest(data.body, bodyKey(metric))) : undefined,
      countsTasks: metric === 'tarefas',
      current: metric === 'manual' ? Number(f.get('current')) : 0,
    }
    update((d) => ({ ...d, goals: goal ? d.goals.map((g) => (g.id === goal.id ? next : g)) : [...d.goals, next] }))
  }

  return (
    <Sheet title={goal ? 'Editar objetivo' : 'Novo objetivo'} onClose={onClose} onSubmit={save}>
      <Field label="Nome" htmlFor="title">
        <input id="title" name="title" required pattern=".*\S.*" defaultValue={goal?.title} autoFocus />
      </Field>
      <Field label="Como medir" htmlFor="measure">
        <select id="measure" value={metric} onChange={(e) => setMetric(e.target.value as GoalMetric)}>
          {Object.entries(GOAL_METRICS).map(([id, m]) => <option key={id} value={id}>{m.name}</option>)}
        </select>
      </Field>
      <div className="grid-2">
        <Field label="Área" htmlFor="area"><AreaSelect name="area" value={goal?.area ?? 'estudos'} /></Field>
        <Field label="Meta" htmlFor="target">
          <input id="target" name="target" type="number" min={1} step="any" required defaultValue={goal?.target ?? 20} />
        </Field>
        <Field label="Unidade" htmlFor="unit">
          <input key={metric} id="unit" name="unit" defaultValue={goal && metricOf(goal) === metric ? goal.unit : GOAL_METRICS[metric].unit} placeholder="R$" />
        </Field>
        <Field label="Prazo" htmlFor="deadline">
          <input id="deadline" name="deadline" type="date" required defaultValue={goal?.deadline ?? addDays(today, 30)} />
        </Field>
        {metric === 'manual' && (
          <Field label="Valor atual" htmlFor="current">
            <input id="current" name="current" type="number" min={0} step="any" required defaultValue={goal?.current ?? 0} />
          </Field>
        )}
      </div>
      {isBodyMetric(metric) && !latest(data.body, bodyKey(metric)) && <p className="warn-text">Registre uma medição em Corpo para acompanhar este objetivo.</p>}
      {goal && (
        <ConfirmButton
          confirm="Excluir objetivo?"
          onConfirm={() => {
            update((d) => ({
              ...d,
              goals: d.goals.filter((g) => g.id !== goal.id),
              tasks: d.tasks.map((t) => (t.goalId === goal.id ? { ...t, goalId: undefined } : t)),
            }))
            onClose()
          }}
        >
          Excluir objetivo
        </ConfirmButton>
      )}
    </Sheet>
  )
}
