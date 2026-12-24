import { addDays, weekday } from './dates'
import { REWARD_BY_DIFFICULTY } from './game'
import { addMonths, commitments } from './finance'
import { syncHabits } from './habits'
import { FOODS, portion } from './nutrition'
import { exerciseFromRoutine, ROUTINE_TEMPLATES } from './training'
import type { AppData, Completion, MealKind, Task, Workout } from './types'

const rewards = [
  { id: 'r1', title: '1 episódio de série', cost: 30 },
  { id: 'r2', title: 'Uma noite de jogo', cost: 80 },
  { id: 'r3', title: 'Pedir o jantar favorito', cost: 200 },
]

export function emptyData(): AppData {
  return {
    version: 1,
    isDemo: false,
    settings: {
      name: 'Herói', wake: '07:00', sleep: '23:00', monthlyBudget: 3000, screenLimitMinutes: 180,
      monthlyIncome: 0, monthlySavings: 0, emergencyReserve: 0,
      heightCm: 0, birthYear: 0, sex: 'm', activity: 1.375, objective: 'manter', waterTargetMl: 2000,
    },
    tasks: [],
    goals: [],
    events: [],
    completions: [],
    metrics: [],
    transactions: [],
    rewards,
    purchases: [],
    workouts: [],
    routines: ROUTINE_TEMPLATES,
    session: null,
    foods: [],
    meals: [],
    body: [],
    books: [],
    readings: [],
    subscriptions: [],
    bills: [],
    cards: [],
    cardPurchases: [],
    payments: [],
    wishes: [],
    categoryBudgets: {},
    checkins: [],
    focus: [],
    timer: null,
    debts: [],
    challenges: [],
    shopping: [],
    skippedCalendars: [],
    accounts: [],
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
    task({ id: 't2', title: 'Treino de força', area: 'fisico', goalId: 'g2', link: { kind: 'treino', target: 30, modality: 'musculacao' }, minutes: 60, difficulty: 'dificil', period: 'manha', recurrence: { kind: 'dias', weekdays: [1, 3, 5] } }),
    task({ id: 't3', title: 'Caminhada', area: 'fisico', link: { kind: 'treino', target: 20, modality: 'caminhada' }, minutes: 30, difficulty: 'facil', period: 'tarde', recurrence: { kind: 'semanal', times: 3 } }),
    task({ id: 't4', title: 'Registrar gastos do dia', area: 'financas', link: { kind: 'gastos', target: 1 }, minutes: 10, difficulty: 'facil', period: 'noite', recurrence: { kind: 'diaria' } }),
    task({ id: 't5', title: 'Atualizar portfólio', area: 'profissional', minutes: 60, difficulty: 'dificil', recurrence: { kind: 'unica', due: addDays(today, 3) } }),
    task({ id: 't6', title: 'Ler 20 minutos', area: 'lazer', link: { kind: 'leitura', target: 20 }, minutes: 30, difficulty: 'facil', period: 'noite', recurrence: { kind: 'diaria' } }),
    task({ id: 't8', title: 'Beber 2 L de água', area: 'saude', minutes: 5, difficulty: 'facil', recurrence: { kind: 'diaria' }, link: { kind: 'agua', target: 2000 } }),
    task({ id: 't9', title: 'Comer 130 g de proteína', area: 'saude', minutes: 5, difficulty: 'media', recurrence: { kind: 'diaria' }, link: { kind: 'proteina', target: 130 } }),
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
        (t.id === 't3' && i % 5 === 0) ||
        (t.id === 't8' && i % 3 !== 1) ||
        (t.id === 't9' && i % 4 === 2)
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
    waterMl: [2100, 1500, 2300, 1800, 2000, 2500, 750][i],
  }))

  const month = today.slice(0, 7)
  const routines = emptyData().routines
  const loads = [[40, 16, 0, 25, 20], [45, 40, 45, 20, 10], [60, 120, 35, 14, 8]]
  const workouts: Workout[] = []
  for (let i = 12; i >= 1; i--) {
    const date = addDays(today, -i)
    const n = [1, 3, 5].indexOf(weekday(date))
    if (n >= 0) {
      const r = routines[n]!
      const exercises = r.exercises.map((e, j) => exerciseFromRoutine([], { ...e, load: loads[n]![j]! }))
      workouts.push({ id: `w-${date}`, date, modality: 'musculacao', title: r.name, minutes: 55, exercises })
    } else if (i % 3 === 0)
      workouts.push({ id: `w-${date}`, date, modality: 'corrida', title: 'Corrida leve', minutes: 30 - (i % 2) * 2, distanceKm: 4.2 + (i % 4) * 0.3 })
  }

  const meal = (id: string, kind: MealKind, name: string, grams: number) => ({
    id, date: today, meal: kind, ...portion(FOODS.find((f) => f.name === name)!, grams),
  })

  const data: AppData = {
    ...emptyData(),
    settings: {
      ...emptyData().settings,
      monthlyIncome: 4500, monthlySavings: 500, emergencyReserve: 1800,
      heightCm: 175, birthYear: 1995, sex: 'm', activity: 1.55, objective: 'perder',
    },
    isDemo: true,
    workouts,
    meals: [
      meal('m1', 'cafe', 'Ovo cozido', 100), meal('m2', 'cafe', 'Pão integral', 60), meal('m3', 'cafe', 'Banana', 90),
      meal('m4', 'almoco', 'Arroz branco cozido', 150), meal('m5', 'almoco', 'Feijão carioca cozido', 120), meal('m6', 'almoco', 'Peito de frango grelhado', 160),
    ],
    body: [56, 42, 28, 14, 0].map((ago, i) => ({
      date: addDays(today, -ago),
      weight: [84.2, 83.1, 82.4, 81.9, 81.1][i],
      bodyFat: [23.5, 22.8, 22.1, 21.7, 21.0][i],
      waist: [93, 92, 90.5, 90, 89][i],
      arm: [34, 34.2, 34.5, 34.6, 35][i],
    })),
    books: [
      { id: 'b1', title: 'O Hobbit', author: 'J. R. R. Tolkien', pages: 336, page: 142, status: 'lendo', startedAt: addDays(today, -12) },
      { id: 'b2', title: 'Dom Casmurro', author: 'Machado de Assis', pages: 256, page: 256, status: 'lido', rating: 5, review: 'A dúvida sobre Capitu continua boa na releitura.', finishedAt: addDays(today, -20) },
      { id: 'b3', title: 'Código Limpo', author: 'Robert C. Martin', pages: 464, page: 0, status: 'quero' },
    ],
    readings: [1, 2, 4, 5, 7, 8].map((ago) => ({ id: `rd${ago}`, bookId: 'b1', date: addDays(today, -ago), pages: 16, minutes: 25 })),
    subscriptions: [
      { id: 's1', name: 'Streaming de vídeo', amount: 44.9, cycle: 'mensal', day: 12, category: 'lazer', active: true },
      { id: 's2', name: 'Música', amount: 21.9, cycle: 'mensal', day: 5, category: 'lazer', active: true },
      { id: 's3', name: 'Academia', amount: 109.9, cycle: 'mensal', day: 10, category: 'saúde', active: true },
      { id: 's4', name: 'Domínio do site', amount: 60, cycle: 'anual', day: 20, month: 3, category: 'trabalho', active: true },
    ],
    bills: [
      { id: 'bl1', name: 'Aluguel', amount: 1400, day: 5, category: 'moradia' },
      { id: 'bl2', name: 'Energia', amount: 165, day: Number(addDays(today, 2).slice(8)), category: 'moradia' },
      { id: 'bl3', name: 'Internet', amount: 99.9, day: 15, category: 'moradia' },
    ],
    cards: [{ id: 'cd1', name: 'principal', limit: 5000, closingDay: 28, dueDay: 8 }],
    cardPurchases: [
      { id: 'cp1', cardId: 'cd1', date: `${addMonths(month, -2)}-15`, amount: 1200, installments: 10, description: 'Celular', category: 'eletrônicos' },
      { id: 'cp2', cardId: 'cd1', date: `${addMonths(month, -1)}-10`, amount: 240, installments: 3, description: 'Tênis de corrida', category: 'saúde' },
    ],
    wishes: [{ id: 'ws1', title: 'Fone com cancelamento de ruído', price: 900, installments: 3, necessity: 2, category: 'eletrônicos', createdAt: addDays(today, -4) }],
    categoryBudgets: { 'alimentação': 600, lazer: 300, mercado: 900 },
    checkins: [1, 2, 3, 4, 5, 6].map((ago) => ({ date: addDays(today, -ago), energy: [4, 3, 5, 2, 4, 3][ago - 1], mood: [4, 4, 5, 3, 4, 3][ago - 1] })),
    focus: [1, 3].map((ago) => ({ id: `f${ago}`, date: addDays(today, -ago), minutes: 50 })),
    debts: [{ id: 'd1', name: 'Empréstimo pessoal', balance: 2400, monthly: 220, rate: 1.9, day: 25 }],
    challenges: [{ id: 'ch1', title: '21 dias de leitura', days: 21, start: addDays(today, -9), taskIds: ['t6'] }],
    shopping: [{ id: 'sh1', name: 'Ovos', done: false }, { id: 'sh2', name: 'Peito de frango', done: false }, { id: 'sh3', name: 'Banana', done: true }],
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
  // contas já vencidas deste mês entram como pagas
  for (const item of commitments(data, month).filter((c) => c.due < today)) {
    const txId = `p-${item.id}`
    data.payments.push({ key: item.key, txId })
    data.transactions.push({ id: txId, date: item.due, amount: -item.amount, category: item.category, description: item.name })
  }
  return syncHabits(data, today)
}
