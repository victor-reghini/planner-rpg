import { describe, expect, it } from 'vitest'
import { parseBackup } from '../store/storage'
import { applyImport, parseImport } from './claudeImport'
import { planDay } from './engine'
import { canBuy, commitments, firstInvoiceMonth, invoiceItems, monthSummary, togglePaid } from './finance'
import { goalRatio, goalValue } from './goals'
import { syncHabits } from './habits'
import { navyBodyFat, targets } from './nutrition'
import { applyPlan, PLANS } from './plans'
import { demoData, emptyData } from './seed'
import { parseRoutineLines, records } from './training'
import type { AppData, Card, Goal, Task } from './types'

const DAY = '2026-03-04'
const card: Card = { id: 'c', name: 'x', limit: 1000, closingDay: 28, dueDay: 8 }
const withData = (extra: Partial<AppData>): AppData => ({ ...emptyData(), ...extra })
const rich = (extra: Partial<AppData> = {}, income = 5000) =>
  withData({ ...extra, settings: { ...emptyData().settings, monthlyIncome: income, emergencyReserve: 20_000 } })

describe('finanças', () => {
  it('coloca a compra na fatura certa e divide as parcelas', () => {
    expect(firstInvoiceMonth(card, '2026-03-28')).toBe('2026-04')
    expect(firstInvoiceMonth(card, '2026-03-29')).toBe('2026-05')
    expect(firstInvoiceMonth({ ...card, closingDay: 3, dueDay: 10 }, '2026-03-02')).toBe('2026-03')
    const purchases = [{ id: 'p', cardId: 'c', date: '2026-03-10', amount: 300, installments: 3, description: '', category: 'x' }]
    expect(['2026-03', '2026-04', '2026-06', '2026-07'].map((m) => invoiceItems(card, purchases, m).reduce((s, x) => s + x.value, 0))).toEqual([0, 100, 100, 0])
  })

  it('pagar uma conta move o valor de pendente para gasto, e desfazer volta', () => {
    const data = rich({ bills: [{ id: 'a', name: 'Aluguel', amount: 1000, day: 31, category: 'moradia' }] })
    const [item] = commitments(data, '2026-04')
    expect(item!.due).toBe('2026-04-30')
    const paid = togglePaid(data, commitments(data, '2026-03')[0]!, DAY, 'tx')
    expect(monthSummary(paid, '2026-03')).toMatchObject({ pending: 0, spent: 1000, free: 4000 })
    expect(togglePaid(paid, commitments(paid, '2026-03')[0]!, DAY, 'y').transactions).toEqual([])
  })

  it('avalia a compra pelo impacto e pela necessidade', () => {
    expect(canBuy(emptyData(), { price: 10, installments: 1, necessity: 3, category: 'x' }, DAY)).toBeNull()
    const ask = (price: number, necessity: number, installments = 1) => canBuy(rich(), { price, installments, necessity, category: 'x' }, DAY)!.verdict
    expect(ask(200, 3)).toBe('liberado')
    expect(ask(2000, 1)).toBe('nao')
    expect(ask(2000, 5)).toBe('liberado')
    expect(ask(9000, 2)).toBe('nao')
    expect(ask(9000, 5)).toBe('esperar')
    expect(ask(400, 1)).toBe('esperar') // desejo acima de 5% da renda
    expect(ask(3000, 3, 10)).toBe('esperar') // parcela pequena, preço alto
  })

  it('percebe parcela que não cabe nos próximos meses', () => {
    const data = rich({ bills: [{ id: 'i', name: 'IPVA', amount: 4900, day: 10, category: 'x', only: '2026-04' }] })
    const result = canBuy(data, { price: 600, installments: 3, necessity: 4, category: 'x' }, DAY)!
    expect(result.verdict).toBe('esperar')
    expect(result.reasons.join()).toContain('04/2026')
  })
})

describe('hábitos ligados aos módulos', () => {
  const water: Task = { id: 'w', title: 'Água', area: 'saude', minutes: 5, difficulty: 'facil', priority: 2, period: 'qualquer', recurrence: { kind: 'diaria' }, createdAt: '2026-03-01', link: { kind: 'agua', target: 2000 } }

  it('conclui quando a meta é batida e desfaz se o registro sumir', () => {
    const data = withData({ tasks: [water], metrics: [{ date: DAY, waterMl: 2000 }] })
    const done = syncHabits(data, DAY)
    expect(done.completions).toMatchObject([{ taskId: 'w', date: DAY, auto: true }])
    expect(syncHabits(done, DAY)).toBe(done)
    expect(syncHabits({ ...done, metrics: [{ date: DAY, waterMl: 500 }] }, DAY).completions).toEqual([])
  })

  it('não ocupa horário nem vaga de missão', () => {
    const plan = planDay(withData({ tasks: [water] }), DAY)
    expect([plan.missions.length, plan.habits.length]).toEqual([0, 1])
  })

  it('um plano pronto cria objetivo e tarefas uma vez só', () => {
    let n = 0
    const plan = PLANS.find((p) => p.id === 'correr')!
    const once = applyPlan(emptyData(), plan, DAY, () => String(n++))
    const twice = applyPlan(once, plan, DAY, () => String(n++))
    expect([once.goals.length, once.tasks.length, twice.goals.length, twice.tasks.length]).toEqual([1, 2, 1, 2])
    expect(once.tasks[0]!.goalId).toBe(once.goals[0]!.id)
  })
})

describe('corpo, treino e importação', () => {
  it('mede o progresso de uma meta de reduzir peso', () => {
    const goal: Goal = { id: 'g', title: '', area: 'saude', target: 76, start: 80, unit: 'kg', deadline: '2026-06-01', createdAt: DAY, countsTasks: false, current: 0, metric: 'peso' }
    const data = withData({ body: [{ date: DAY, weight: 78 }] })
    expect(goalRatio(goal, goalValue(goal, data))).toBeCloseTo(0.5)
  })

  it('calcula metas e gordura estimada', () => {
    const settings = { ...emptyData().settings, heightCm: 175, birthYear: 1996, sex: 'm' as const, activity: 1.2 as const }
    expect(targets(settings, [{ date: DAY, weight: 80 }], DAY)).toMatchObject({ kcal: 2100, protein: 144, estimated: true })
    expect(navyBodyFat('m', 175, 38, 85)).toBeGreaterThan(10)
    expect(navyBodyFat('f', 165, 32, 70)).toBeUndefined()
  })

  it('lê a ficha em texto e acha recordes', () => {
    expect(parseRoutineLines('Supino reto 4x8 42,5kg\nPrancha')).toEqual([
      { name: 'Supino reto', sets: 4, reps: 8, load: 42.5 },
      { name: 'Prancha', sets: 3, reps: 10, load: 0 },
    ])
    expect(records(demoData(DAY).workouts).lifts.length).toBeGreaterThan(5)
  })

  it('importa treino, refeição e medidas sem duplicar', () => {
    const result = parseImport(JSON.stringify({
      tipo: 'planner-rpg',
      treinos: [{ data: DAY, modalidade: 'corrida', minutos: 30, km: 5 }],
      refeicoes: [{ data: DAY, refeicao: 'almoco', nome: 'prato', kcal: 500 }],
      medidas: [{ data: DAY, peso: 80 }],
    }))
    let n = 0
    const once = applyImport(emptyData(), result, DAY, () => String(n++))
    const twice = applyImport(once, result, DAY, () => String(n++))
    expect([twice.workouts.length, twice.meals.length, twice.body.length]).toEqual([1, 1, 1])
  })

  it('carrega um backup da versão anterior sem perder nada', () => {
    const old = { version: 1, tasks: [], completions: [], settings: { name: 'Ana', wake: '06:00' } }
    const data = parseBackup(JSON.stringify(old))
    expect(data.settings).toMatchObject({ name: 'Ana', wake: '06:00', waterTargetMl: 2000 })
    expect([data.workouts, data.books, data.payments]).toEqual([[], [], []])
  })

  it('o exemplo é coerente', () => {
    const data = demoData(DAY)
    expect(new Set(data.completions.map((c) => c.id)).size).toBe(data.completions.length)
    expect(syncHabits(data, DAY)).toBe(data)
  })
})
