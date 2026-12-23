// Planos prontos: um toque cria o objetivo e os hábitos ligados aos módulos.
import { addDays } from './dates'
import { latest, targets } from './nutrition'
import type { AppData, Goal, Task } from './types'

type NewTask = Pick<Task, 'title' | 'area' | 'minutes' | 'difficulty' | 'recurrence'> & Partial<Task>
type NewGoal = Pick<Goal, 'title' | 'area' | 'target' | 'unit' | 'deadline' | 'metric'> & Partial<Goal>

export interface PlanTemplate {
  id: string
  name: string
  description: string
  build: (data: AppData, today: string) => { goal?: NewGoal; tasks: NewTask[] }
}

const water: NewTask = { title: 'Beber 2 L de água', area: 'saude', minutes: 5, difficulty: 'facil', recurrence: { kind: 'diaria' }, link: { kind: 'agua', target: 2000 } }
const sleep: NewTask = { title: 'Dormir 7 horas', area: 'saude', minutes: 5, difficulty: 'media', recurrence: { kind: 'diaria' }, link: { kind: 'sono', target: 7 } }
const protein = (data: AppData, today: string): NewTask => {
  const g = targets(data.settings, data.body, today).protein
  return { title: `Comer ${g} g de proteína`, area: 'saude', minutes: 5, difficulty: 'media', recurrence: { kind: 'diaria' }, link: { kind: 'proteina', target: g } }
}

export const PLANS: PlanTemplate[] = [
  {
    id: 'emagrecer',
    name: 'Perder peso',
    description: '5% do peso em 90 dias, com caminhada, água e refeições registradas.',
    build: (data, today) => {
      const weight = latest(data.body, 'weight')
      return {
        goal: weight ? { title: 'Perder 5% do peso', area: 'saude', metric: 'peso', unit: 'kg', start: weight, target: +(weight * 0.95).toFixed(1), deadline: addDays(today, 90) } : undefined,
        tasks: [
          { title: 'Caminhar 30 min', area: 'fisico', minutes: 30, difficulty: 'facil', recurrence: { kind: 'semanal', times: 4 }, link: { kind: 'treino', target: 30, modality: 'caminhada' } },
          { title: 'Registrar 3 refeições', area: 'saude', minutes: 5, difficulty: 'facil', recurrence: { kind: 'diaria' }, link: { kind: 'refeicoes', target: 3 } },
          water,
        ],
      }
    },
  },
  {
    id: 'hipertrofia',
    name: 'Ganhar massa',
    description: 'Musculação 4x por semana, proteína na meta e sono em dia.',
    build: (data, today) => ({
      goal: { title: '48 treinos em 3 meses', area: 'fisico', metric: 'treinos', unit: 'treinos', target: 48, deadline: addDays(today, 90) },
      tasks: [
        { title: 'Musculação', area: 'fisico', minutes: 60, difficulty: 'dificil', recurrence: { kind: 'semanal', times: 4 }, link: { kind: 'treino', target: 30, modality: 'musculacao' } },
        protein(data, today),
        sleep,
      ],
    }),
  },
  {
    id: 'correr',
    name: 'Começar a correr',
    description: '3 corridas por semana e 60 km acumulados em 2 meses.',
    build: (_, today) => ({
      goal: { title: 'Correr 60 km', area: 'fisico', metric: 'km', unit: 'km', target: 60, deadline: addDays(today, 60) },
      tasks: [{ title: 'Correr', area: 'fisico', minutes: 35, difficulty: 'media', recurrence: { kind: 'semanal', times: 3 }, link: { kind: 'treino', target: 20, modality: 'corrida' } }, water],
    }),
  },
  {
    id: 'ler',
    name: 'Ler 12 livros no ano',
    description: '20 minutos de leitura por dia.',
    build: (_, today) => ({
      goal: { title: 'Ler 12 livros', area: 'estudos', metric: 'livros', unit: 'livros', target: 12, deadline: addDays(today, 365) },
      tasks: [{ title: 'Ler 20 minutos', area: 'estudos', minutes: 20, difficulty: 'facil', recurrence: { kind: 'diaria' }, period: 'noite', link: { kind: 'leitura', target: 20 } }],
    }),
  },
]

export function applyPlan(data: AppData, plan: PlanTemplate, today: string, makeId: () => string): AppData {
  const { goal, tasks } = plan.build(data, today)
  const existingGoal = goal && data.goals.find((g) => g.title === goal.title)
  const goalId = existingGoal?.id ?? (goal ? makeId() : undefined)
  const titles = new Set(data.tasks.map((t) => t.title.toLowerCase()))
  return {
    ...data,
    goals: goal && !existingGoal ? [...data.goals, { current: 0, countsTasks: false, ...goal, id: goalId!, createdAt: today }] : data.goals,
    tasks: [
      ...data.tasks,
      ...tasks
        .filter((t) => !titles.has(t.title.toLowerCase()))
        // o primeiro hábito fica ligado ao objetivo do plano
        .map((t, i): Task => ({ priority: 2, period: 'qualquer', ...t, goalId: i === 0 ? goalId : undefined, id: makeId(), createdAt: today })),
    ],
  }
}
