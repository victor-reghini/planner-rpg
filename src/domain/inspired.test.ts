import { describe, expect, it } from 'vitest'
import { planDay } from './engine'
import { commitments, debtBalance, monthsToPayOff, perDay, togglePaid } from './finance'
import { challengeDays, coinBalance } from './game'
import { applyQuick, parseQuick } from './quickAdd'
import { demoData, emptyData } from './seed'

const DAY = '2026-03-04' // quarta-feira

describe('adicionar qualquer coisa', () => {
  const q = (text: string) => parseQuick(text, DAY)

  it('entende água, sono e gastos', () => {
    expect(q('água 300')).toEqual({ kind: 'agua', ml: 300 })
    expect(q('dormi 6,5h')).toEqual({ kind: 'sono', hours: 6.5 })
    expect(q('café 4,50')).toEqual({ kind: 'gasto', description: 'café', amount: 4.5 })
    expect(q('gastei 30 no mercado')).toEqual({ kind: 'gasto', description: 'mercado', amount: 30 })
    expect(q('ler 20 páginas')).toMatchObject({ kind: 'tarefa' })
  })

  it('entende compromissos e tarefas com data', () => {
    expect(q('dentista ter 16h')).toEqual({ kind: 'evento', title: 'dentista', date: '2026-03-10', start: '16:00', end: '17:00' })
    expect(q('Reunião amanhã às 9:30')).toMatchObject({ title: 'Reunião', date: '2026-03-05', start: '09:30' })
    expect(q('comprar presente 12/3')).toEqual({ kind: 'tarefa', title: 'comprar presente', due: '2026-03-12' })
    expect(q('academia sábado')).toMatchObject({ kind: 'tarefa', title: 'academia', due: '2026-03-07' })
  })

  it('soma água ao que já existe', () => {
    const data = { ...emptyData(), metrics: [{ date: DAY, waterMl: 500 }] }
    expect(applyQuick(data, q('água 300')!, DAY, 'x').metrics[0]!.waterMl).toBe(800)
  })
})

describe('dívidas, desafios e energia', () => {
  it('calcula a quitação e abate o saldo a cada parcela paga', () => {
    expect(monthsToPayOff(1000, 100, 0)).toBe(10)
    expect(monthsToPayOff(1000, 10, 2)).toBeNull()
    const debt = { id: 'd', name: 'x', balance: 1000, monthly: 100, rate: 0, day: 10 }
    const data = { ...emptyData(), debts: [debt] }
    const paid = togglePaid(data, commitments(data, '2026-03')[0]!, DAY, 'tx')
    expect(debtBalance(paid, debt)).toBe(900)
    expect(perDay(280, DAY)).toEqual({ days: 28, value: 10 })
  })

  it('paga o prêmio do desafio só quando todos os dias são cumpridos', () => {
    const done = (date: string) => ({ id: date, taskId: 't', title: '', area: 'saude' as const, date, minutes: 1, xp: 0, coins: 0 })
    const challenge = { id: 'c', title: '', days: 2, start: '2026-03-02', taskIds: ['t'] }
    const one = { ...emptyData(), challenges: [challenge], completions: [done('2026-03-02')] }
    expect([challengeDays(one, challenge, DAY).length, coinBalance(one, DAY)]).toEqual([1, 0])
    expect(coinBalance({ ...one, completions: [done('2026-03-02'), done(DAY)] }, DAY)).toBe(6)
  })

  it('energia baixa deixa o dia mais leve', () => {
    expect(planDay({ ...emptyData(), checkins: [{ date: DAY, energy: 2 }] }, DAY).load).toBe('normal')
  })

  it('o exemplo traz as novidades', () => {
    const data = demoData(DAY)
    expect([data.debts.length, data.challenges.length, data.shopping.length]).toEqual([1, 1, 3])
  })
})
