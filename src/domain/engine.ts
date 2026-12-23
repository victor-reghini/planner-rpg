// Motor de missões: transforma tarefas, objetivos, agenda e histórico no plano de um dia.
// É uma função pura: o mesmo estado gera sempre o mesmo plano.
import { addDays, diffDays, toHHMM, toMinutes, weekStart, weekday } from './dates'
import { goalRatio, goalValue } from './goals'
import { isPassive } from './habits'
import type { AppData, CalEvent, Completion, Goal, Task } from './types'

export type LoadLevel = 'leve' | 'normal' | 'corrido'

export const BUDGETS: Record<LoadLevel, { maxMissions: number; maxMinutes: number }> = {
  leve: { maxMissions: 6, maxMinutes: 270 },
  normal: { maxMissions: 4, maxMinutes: 180 },
  corrido: { maxMissions: 2, maxMinutes: 60 },
}

const BUFFER = 10
const PERIODS = { manha: [300, 720], tarde: [720, 1080], noite: [1080, 1440], qualquer: [0, 1440] } as const

export interface Mission {
  task: Task
  start: string
  end: string
  done: boolean
  reason: string
  conflict?: string
}

export interface Deferred {
  task: Task
  reason: string
}

export interface DayPlan {
  date: string
  load: LoadLevel
  busyMinutes: number
  shortSleep: boolean
  lowEnergy: boolean
  events: CalEvent[]
  missions: Mission[]
  deferred: Deferred[]
  /** hábitos do dia: não ocupam horário nem entram no limite */
  habits: { task: Task; done: boolean }[]
}

type Interval = [number, number]

export function eventsOn(events: CalEvent[], date: string): CalEvent[] {
  return events
    .filter((e) => (e.weekdays?.length ? date >= e.date && e.weekdays.includes(weekday(date)) : e.date === date))
    .sort((a, b) => a.start.localeCompare(b.start))
}

function merge(intervals: Interval[]): Interval[] {
  const out: Interval[] = []
  for (const [s, e] of [...intervals].sort((a, b) => a[0] - b[0])) {
    const last = out[out.length - 1]
    if (last && s <= last[1]) last[1] = Math.max(last[1], e)
    else out.push([s, e])
  }
  return out
}

function dayWindow(data: AppData): Interval {
  const wake = toMinutes(data.settings.wake)
  let sleep = toMinutes(data.settings.sleep)
  if (sleep <= wake) sleep = 1440 // dorme depois da meia-noite
  return [wake, sleep]
}

export function loadLevel(busyMinutes: number): LoadLevel {
  if (busyMinutes >= 420) return 'corrido'
  if (busyMinutes >= 240) return 'normal'
  return 'leve'
}

const lowerLoad: Record<LoadLevel, LoadLevel> = { leve: 'normal', normal: 'corrido', corrido: 'corrido' }

/** 0..1: quanto o objetivo está atrasado em relação ao ritmo esperado */
export function goalLag(goal: Goal, data: AppData, completions: Completion[], date: string): number {
  const total = Math.max(1, diffDays(goal.createdAt, goal.deadline))
  const expected = Math.min(1, Math.max(0, diffDays(goal.createdAt, date) / total))
  const actual = goalRatio(goal, goalValue(goal, data, completions, date))
  return Math.max(0, expected - actual)
}

interface Candidate {
  task: Task
  score: number
  reason: string
}

function candidate(data: AppData, task: Task, date: string, history: Completion[]): Candidate | null {
  if (task.createdAt > date) return null
  const mine = history.filter((c) => c.taskId === task.id)
  const rec = task.recurrence
  let urgency = 0
  let reason = ''

  if (rec.kind === 'diaria') {
    urgency = 8
    reason = 'Hábito diário'
  } else if (rec.kind === 'dias') {
    if (!rec.weekdays.includes(weekday(date))) return null
    urgency = 12
    reason = 'Dia marcado na sua rotina'
  } else if (rec.kind === 'semanal') {
    const start = weekStart(date)
    const done = mine.filter((c) => c.date >= start).length
    const remaining = rec.times - done
    if (remaining <= 0) return null
    const daysLeft = 7 - diffDays(start, date)
    urgency = Math.min(1, remaining / daysLeft) * 30
    reason = `${done} de ${rec.times} nesta semana`
  } else {
    if (mine.length) return null
    if (rec.due) {
      const left = diffDays(date, rec.due)
      urgency = left <= 0 ? 45 : Math.max(4, 32 - left * 4)
      reason = left < 0 ? 'Prazo vencido' : left === 0 ? 'Vence hoje' : `Vence em ${left} ${left === 1 ? 'dia' : 'dias'}`
    } else {
      urgency = 4
      reason = 'Tarefa pendente'
    }
  }

  let score = task.priority * 10 + urgency

  const goal = data.goals.find((g) => g.id === task.goalId)
  if (goal) {
    const lag = goalLag(goal, data, history, date)
    score += 4 + lag * 30
    if (lag > 0.1) reason = `Objetivo atrasado: ${goal.title}`
  }

  const recent = addDays(date, -3)
  if (!history.some((c) => c.area === task.area && c.date >= recent)) score += 6

  if (task.fixedTime) score += 100
  return { task, score, reason }
}

function findSlot(busy: Interval[], [from, to]: Interval, minutes: number): number | null {
  let cursor = from
  for (const [s, e] of busy) {
    if (cursor + minutes <= Math.min(s, to)) return cursor
    cursor = Math.max(cursor, e + BUFFER)
  }
  return cursor + minutes <= to ? cursor : null
}

export function planDay(data: AppData, date: string, completions: Completion[] = data.completions): DayPlan {
  // Só o histórico anterior ao dia entra no cálculo: concluir uma missão não reembaralha o plano.
  const history = completions.filter((c) => c.date < date)
  const doneToday = new Set(completions.filter((c) => c.date === date).map((c) => c.taskId))

  const events = eventsOn(data.events, date)
  const [wake, sleep] = dayWindow(data)
  const busy: Interval[] = merge(
    events
      .filter((e) => !e.allDay)
      .map((e): Interval => [Math.max(wake, toMinutes(e.start)), Math.min(sleep, toMinutes(e.end))])
      .filter(([s, e]) => e > s),
  )
  const busyMinutes = busy.reduce((sum, [s, e]) => sum + e - s, 0)

  const lastSleep = data.metrics.find((m) => m.date === date)?.sleepHours
  const shortSleep = lastSleep !== undefined && lastSleep < 6
  const base = loadLevel(busyMinutes)
  const energy = data.checkins.find((c) => c.date === date)?.energy
  const lowEnergy = energy !== undefined && energy <= 2
  const load = shortSleep || lowEnergy ? lowerLoad[base] : base
  const budget = BUDGETS[load]

  const candidates = data.tasks
    .map((t) => candidate(data, t, date, history))
    .filter((c): c is Candidate => c !== null)
  const habits = candidates.filter((c) => isPassive(c.task)).map(({ task }) => ({ task, done: doneToday.has(task.id) }))
  const scheduled = candidates
    .filter((c) => !isPassive(c.task))
    .sort((a, b) => b.score - a.score || a.task.id.localeCompare(b.task.id))

  const missions: Mission[] = []
  const deferred: Deferred[] = []
  let occupied = busy
  let used = 0

  for (const { task, reason } of scheduled) {
    const done = doneToday.has(task.id)
    // num dia leve, a primeira missão entra mesmo sendo mais longa que o limite
    const tooLong = used + task.minutes > budget.maxMinutes && !(load === 'leve' && used === 0)
    if (missions.length >= budget.maxMissions || tooLong) {
      const why = load === 'corrido' ? 'Dia corrido' : 'Passa do limite do dia'
      deferred.push({ task, reason: why })
      continue
    }

    let start: number | null = null
    let conflict: string | undefined
    if (task.fixedTime) {
      const wanted = toMinutes(task.fixedTime)
      const clash = events.find(
        (e) => !e.allDay && wanted < toMinutes(e.end) && wanted + task.minutes > toMinutes(e.start),
      )
      const taken = occupied.some(([s, e]) => wanted < e && wanted + task.minutes > s)
      if (!taken) start = wanted
      else {
        start = findSlot(occupied, [wanted, sleep], task.minutes) ?? findSlot(occupied, [wake, sleep], task.minutes)
        conflict = `${task.fixedTime} conflita com ${clash?.title ?? 'outra missão'}`
      }
    } else {
      const [ps, pe] = PERIODS[task.period]
      start =
        findSlot(occupied, [Math.max(wake, ps), Math.min(sleep, pe)], task.minutes) ??
        findSlot(occupied, [wake, sleep], task.minutes)
    }

    if (start === null) {
      deferred.push({ task, reason: 'Sem horário livre' })
      continue
    }
    occupied = merge([...occupied, [start, start + task.minutes]])
    used += task.minutes
    missions.push({ task, start: toHHMM(start), end: toHHMM(start + task.minutes), done, reason, conflict })
  }

  // Algo concluído fora do plano (missão bônus) continua visível no dia.
  for (const { task } of deferred.filter((d) => doneToday.has(d.task.id))) {
    missions.push({ task, start: '', end: '', done: true, reason: 'Missão bônus' })
  }
  const pending = deferred.filter((d) => !doneToday.has(d.task.id))

  missions.sort((a, b) => (a.start || '99').localeCompare(b.start || '99'))
  return { date, load, busyMinutes, shortSleep, lowEnergy, events, missions, deferred: pending, habits }
}

/** Projeta os próximos dias supondo que as missões de cada um serão cumpridas. */
export function planAhead(data: AppData, from: string, days: number): DayPlan[] {
  let history = data.completions
  return Array.from({ length: days }, (_, i) => {
    const date = addDays(from, i)
    const plan = planDay(data, date, history)
    history = [
      ...history,
      ...plan.missions
        .filter((m) => !m.done)
        .map((m) => ({
          id: `sim-${date}-${m.task.id}`,
          taskId: m.task.id,
          title: m.task.title,
          area: m.task.area,
          date,
          minutes: m.task.minutes,
          xp: 0,
          coins: 0,
        })),
    ]
    return plan
  })
}
