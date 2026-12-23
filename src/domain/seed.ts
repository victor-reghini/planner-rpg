import { addDays, weekday } from './dates'
import { REWARD_BY_DIFFICULTY } from './game'
import type { AppData, Completion, Task } from './types'

const rewards = [
  { id: 'r1', title: '1 episódio de série', cost: 30 },
  { id: 'r2', title: 'Uma noite de jogo', cost: 80 },
  { id: 'r3', title: 'Pedir o jantar favorito', cost: 200 },
]

export function emptyData(): AppData {
  return {
    version: 1,
    isDemo: false,
    settings: { name: 'Herói', wake: '07:00', sleep: '23:00', monthlyBudget: 3000, screenLimitMinutes: 180 },
    tasks: [],
    goals: [],
    events: [],
    completions: [],
    metrics: [],
    transactions: [],
    rewards,
    purchases: [],
  }
}

/** Dados fictícios para o primeiro acesso, sempre relativos a hoje. */
export function demoData(today: string): AppData {
  const since = addDays(today, -14)
  const task = (t: Omit<Task, 'createdAt' | 'priority' | 'period'> & Partial<Task>): Task => ({
    createdAt: since,
    priority: 2,
    period: 'qualquer',
    ...t,
  })
  const tasks: Task[] = [
    task({ id: 't1', title: 'Estudar TypeScript', area: 'estudos', goalId: 'g1', minutes: 45, difficulty: 'media', priority: 3, period: 'noite', recurrence: { kind: 'semanal', times: 5 } }),
    task({ id: 't2', title: 'Treino de força', area: 'fisico', goalId: 'g2', minutes: 60, difficulty: 'dificil', period: 'manha', recurrence: { kind: 'dias', weekdays: [1, 3, 5] } }),
    task({ id: 't3', title: 'Caminhada', area: 'fisico', minutes: 30, difficulty: 'facil', period: 'tarde', recurrence: { kind: 'semanal', times: 3 } }),
    task({ id: 't4', title: 'Registrar gastos do dia', area: 'financas', minutes: 10, difficulty: 'facil', period: 'noite', recurrence: { kind: 'diaria' } }),
    task({ id: 't5', title: 'Atualizar portfólio', area: 'profissional', minutes: 60, difficulty: 'dificil', recurrence: { kind: 'unica', due: addDays(today, 3) } }),
    task({ id: 't6', title: 'Ler 20 páginas', area: 'lazer', minutes: 30, difficulty: 'facil', period: 'noite', recurrence: { kind: 'diaria' } }),
    task({ id: 't7', title: 'Planejar a semana', area: 'profissional', minutes: 20, difficulty: 'facil', period: 'manha', recurrence: { kind: 'dias', weekdays: [1] } }),
  ]

  const completions: Completion[] = []
  for (let i = 13; i >= 1; i--) {
    const date = addDays(today, -i)
    for (const t of tasks) {
      const due =
        (t.id === 't4' && i % 4 !== 0) ||
        (t.id === 't6' && i % 3 !== 0) ||
        (t.id === 't1' && i % 2 === 0) ||
        (t.id === 't2' && [1, 3, 5].includes(weekday(date))) ||
        (t.id === 't3' && i % 5 === 0)
      if (due)
        completions.push({ id: `c-${date}-${t.id}`, taskId: t.id, title: t.title, area: t.area, date, minutes: t.minutes, ...REWARD_BY_DIFFICULTY[t.difficulty] })
    }
  }

  const metrics = Array.from({ length: 7 }, (_, i) => ({
    date: addDays(today, i - 6),
    sleepHours: [7.2, 6.4, 7.8, 5.9, 7.0, 8.1, 7.4][i],
    steps: [6200, 9100, 4300, 7800, 10400, 5600, 3100][i],
    workoutMinutes: [60, 0, 55, 30, 62, 0, 0][i],
    screenMinutes: [245, 190, 310, 220, 175, 260, 140][i],
  }))

  return {
    ...emptyData(),
    isDemo: true,
    tasks,
    completions,
    metrics,
    goals: [
      { id: 'g1', title: 'Concluir o curso de TypeScript', area: 'estudos', target: 30, unit: 'sessões', deadline: addDays(today, 30), createdAt: since, countsTasks: true, current: 0 },
      { id: 'g2', title: '24 treinos em 2 meses', area: 'fisico', target: 24, unit: 'treinos', deadline: addDays(today, 46), createdAt: since, countsTasks: true, current: 0 },
      { id: 'g3', title: 'Reserva de emergência', area: 'financas', target: 6000, unit: 'R$', deadline: addDays(today, 180), createdAt: since, countsTasks: false, current: 1800 },
    ],
    events: [
      { id: 'e1', title: 'Trabalho', date: since, start: '09:00', end: '12:00', weekdays: [1, 2, 3, 4, 5], source: 'exemplo' },
      { id: 'e2', title: 'Trabalho', date: since, start: '13:00', end: '18:00', weekdays: [1, 2, 3, 4, 5], source: 'exemplo' },
      { id: 'e3', title: 'Dentista', date: addDays(today, 1), start: '18:30', end: '19:30', source: 'exemplo' },
      { id: 'e4', title: 'Almoço em família', date: addDays(today, (7 - weekday(today)) % 7), start: '12:00', end: '16:00', source: 'exemplo' },
    ],
    transactions: [
      { id: 'x1', date: today, amount: -38.5, category: 'alimentação', description: 'Almoço' },
      { id: 'x2', date: addDays(today, -1), amount: -120, category: 'transporte', description: 'Combustível' },
      { id: 'x3', date: addDays(today, -2), amount: -89.9, category: 'lazer', description: 'Cinema' },
      { id: 'x4', date: addDays(today, -4), amount: -410, category: 'mercado', description: 'Compra da semana' },
      { id: 'x5', date: addDays(today, -6), amount: 4500, category: 'salário', description: 'Salário' },
    ],
  }
}
