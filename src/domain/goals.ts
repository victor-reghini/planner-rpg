import { latest } from './nutrition'
import type { AppData, Completion, Goal, GoalMetric } from './types'

export const GOAL_METRICS: Record<GoalMetric, { name: string; unit: string }> = {
  tarefas: { name: 'Missões das tarefas vinculadas', unit: 'missões' },
  manual: { name: 'Valor que eu atualizo (R$, etc.)', unit: '' },
  peso: { name: 'Peso corporal', unit: 'kg' },
  gordura: { name: 'Gordura corporal', unit: '%' },
  cintura: { name: 'Cintura', unit: 'cm' },
  treinos: { name: 'Treinos registrados', unit: 'treinos' },
  km: { name: 'Quilômetros percorridos', unit: 'km' },
  livros: { name: 'Livros terminados', unit: 'livros' },
}

export const metricOf = (g: Goal): GoalMetric => g.metric ?? (g.countsTasks ? 'tarefas' : 'manual')

const BODY_KEY = { peso: 'weight', gordura: 'bodyFat', cintura: 'waist' } as const

export const isBodyMetric = (m: GoalMetric): m is keyof typeof BODY_KEY => m in BODY_KEY

export const bodyKey = (m: keyof typeof BODY_KEY) => BODY_KEY[m]

/** valor atual do objetivo; `before` limita ao que foi registrado antes dessa data */
export function goalValue(goal: Goal, data: AppData, completions: Completion[] = data.completions, before?: string): number {
  const metric = metricOf(goal)
  const inRange = (date: string) => date >= goal.createdAt && (!before || date < before)
  if (metric === 'manual') return goal.current
  if (metric === 'tarefas') {
    const ids = new Set(data.tasks.filter((t) => t.goalId === goal.id).map((t) => t.id))
    return completions.filter((c) => ids.has(c.taskId)).length
  }
  if (isBodyMetric(metric)) return latest(data.body, BODY_KEY[metric], before) ?? goal.start ?? 0
  if (metric === 'treinos') return data.workouts.filter((w) => inRange(w.date)).length
  if (metric === 'km') return +data.workouts.filter((w) => inRange(w.date)).reduce((s, w) => s + (w.distanceKm ?? 0), 0).toFixed(1)
  return data.books.filter((b) => b.status === 'lido' && b.finishedAt && inRange(b.finishedAt)).length
}

/** 0..1 do caminho até a meta, inclusive quando a meta é diminuir um valor */
export function goalRatio(goal: Goal, value: number): number {
  const start = isBodyMetric(metricOf(goal)) ? (goal.start ?? value) : 0
  if (start === goal.target) return value === goal.target ? 1 : 0
  return Math.min(1, Math.max(0, (value - start) / (goal.target - start)))
}
