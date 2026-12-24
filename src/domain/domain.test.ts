import { calendarMissions } from './missions'
import { describe, expect, it } from 'vitest'
import { applyImport, parseImport } from './claudeImport'
import { BUDGETS, planAhead, planDay } from './engine'
import { levelFor, streak } from './game'
import { parseIcs } from './ics'
import { demoData, emptyData } from './seed'
import type { AppData, CalEvent, Completion, Task } from './types'

const DAY = '2026-03-04' // quarta-feira

const task = (id: string, extra: Partial<Task> = {}): Task => ({
  id, title: id, area: 'estudos', minutes: 30, difficulty: 'media', priority: 2,
  recurrence: { kind: 'diaria' }, period: 'qualquer', createdAt: '2026-03-01', ...extra,
})
const event = (start: string, end: string): CalEvent => ({ id: start, title: 'Reunião', date: DAY, start, end, source: 'manual' })
const withData = (extra: Partial<AppData>): AppData => ({ ...emptyData(), ...extra })
const done = (taskId: string, date: string): Completion => ({
  id: `${taskId}-${date}`, taskId, title: taskId, area: 'estudos', date, minutes: 30, xp: 20, coins: 10,
})
const overlaps = (aStart: string, aEnd: string, bStart: string, bEnd: string) => aStart < bEnd && aEnd > bStart

describe('motor de missões', () => {
  const many = Array.from({ length: 8 }, (_, i) => task(`t${i}`))

  it('dá menos missões em dia corrido', () => {
    const free = planDay(withData({ tasks: many }), DAY)
    const busy = planDay(withData({ tasks: many, events: [event('08:00', '17:00')] }), DAY)
    expect(free.load).toBe('leve')
    expect(free.missions).toHaveLength(BUDGETS.leve.maxMissions)
    expect(busy.load).toBe('corrido')
    expect(busy.missions).toHaveLength(BUDGETS.corrido.maxMissions)
    expect(busy.deferred).toHaveLength(6)
  })

  it('nunca sobrepõe missões à agenda nem entre si', () => {
    const plan = planDay(withData({ tasks: many, events: [event('07:00', '08:00'), event('09:00', '11:00')] }), DAY)
    plan.missions.forEach((m, i) => {
      for (const e of plan.events) expect(overlaps(m.start, m.end, e.start, e.end)).toBe(false)
      for (const other of plan.missions.slice(i + 1)) expect(overlaps(m.start, m.end, other.start, other.end)).toBe(false)
    })
  })

  it('remarca horário fixo em conflito e avisa', () => {
    const data = withData({ tasks: [task('a', { fixedTime: '10:00' })], events: [event('09:30', '11:00')] })
    const [mission] = planDay(data, DAY).missions
    expect(mission!.start >= '11:00').toBe(true)
    expect(mission!.conflict).toContain('Reunião')
  })

  it('concluir uma missão não reembaralha o plano', () => {
    const data = withData({ tasks: many })
    const before = planDay(data, DAY).missions.map((m) => [m.task.id, m.start])
    const after = planDay({ ...data, completions: [done('t2', DAY)] }, DAY)
    expect(after.missions.map((m) => [m.task.id, m.start])).toEqual(before)
    expect(after.missions.find((m) => m.task.id === 't2')!.done).toBe(true)
  })

  it('respeita a meta semanal e tarefas únicas já feitas', () => {
    const data = withData({
      tasks: [task('w', { recurrence: { kind: 'semanal', times: 2 } }), task('u', { recurrence: { kind: 'unica' } })],
      completions: [done('w', '2026-03-02'), done('w', '2026-03-03'), done('u', '2026-03-03')],
    })
    expect(planDay(data, DAY).missions).toHaveLength(0)
  })

  it('reduz o dia quando o sono foi curto', () => {
    expect(planDay(withData({ metrics: [{ date: DAY, sleepHours: 5 }] }), DAY).load).toBe('normal')
  })

  it('a projeção semanal não repete uma tarefa única', () => {
    const plans = planAhead(withData({ tasks: [task('u', { recurrence: { kind: 'unica' } })] }), DAY, 3)
    expect(plans.map((p) => p.missions.length)).toEqual([1, 0, 0])
  })

  it('os dados de exemplo geram missões', () => {
    expect(planDay(demoData(DAY), DAY).missions.length).toBeGreaterThan(0)
  })
})

describe('gamificação', () => {
  it('calcula nível e sequência', () => {
    expect(levelFor(0)).toEqual({ level: 1, into: 0, needed: 100 })
    expect(levelFor(260)).toEqual({ level: 3, into: 10, needed: 200 })
    expect(streak([done('a', '2026-03-02'), done('a', '2026-03-03')], DAY)).toBe(2)
    expect(streak([done('a', '2026-03-02')], DAY)).toBe(0)
  })
})

describe('importação .ics', () => {
  it('expande repetição semanal, respeita exceções e dias inteiros', () => {
    const ics = [
      'BEGIN:VCALENDAR', 'BEGIN:VEVENT', 'UID:a', 'SUMMARY:Aula\\, inglês',
      'DTSTART;TZID=America/Sao_Paulo:20260302T190000', 'DTEND;TZID=America/Sao_Paulo:20260302T200000',
      'RRULE:FREQ=WEEKLY;BYDAY=MO,WE;COUNT=4', 'EXDATE;TZID=America/Sao_Paulo:20260304T190000',
      'BEGIN:VALARM', 'SUMMARY:alarme', 'END:VALARM', 'END:VEVENT',
      'BEGIN:VEVENT', 'UID:b', 'SUMMARY:Feriado', 'DTSTART;VALUE=DATE:20260305', 'END:VEVENT', 'END:VCALENDAR',
    ].join('\r\n')
    const events = parseIcs(ics, '2026-03-01', '2026-03-31')
    expect(events.filter((e) => e.title === 'Aula, inglês').map((e) => e.date)).toEqual(['2026-03-02', '2026-03-09', '2026-03-11'])
    expect(events.find((e) => e.title === 'Feriado')).toMatchObject({ allDay: true, date: '2026-03-05' })
  })
})

describe('importação do Claude', () => {
  const answer = '```json\n{"tipo":"planner-rpg","metricas":[{"data":"2026-03-04","sono_horas":7,"passos":-3}],"transacoes":[{"data":"2026-03-04","valor":-20,"descricao":"café"}],"tarefas":[{"titulo":"Ler","area":"estudos"},{"titulo":"x","area":"nada"}]}\n```'

  it('aceita o bloco, descarta valores inválidos e não duplica', () => {
    const result = parseImport(answer)
    expect(result.metrics).toEqual([{ date: '2026-03-04', sleepHours: 7 }])
    expect(result.warnings).toHaveLength(2)
    let n = 0
    const once = applyImport(emptyData(), result, DAY, () => String(n++))
    const twice = applyImport(once, result, DAY, () => String(n++))
    expect([twice.transactions.length, twice.tasks.length, twice.metrics.length]).toEqual([1, 1, 1])
  })

  it('explica o que há de errado', () => {
    expect(() => parseImport('oi')).toThrow(/JSON/)
    expect(() => parseImport('{"a":1}')).toThrow(/tipo/)
  })
})

describe('missões para a agenda', () => {
  it('leva só as que têm horário, e desvia dos compromissos', () => {
    const data = demoData('2026-03-09')
    const busy = { ...data, events: [{ id: 'g', title: 'Plantão', date: '2026-03-09', start: '07:00', end: '18:00', source: 'google' as const }] }
    const list = calendarMissions(busy, '2026-03-09')
    expect(list.length).toBeGreaterThan(0)
    expect(list.every((m) => m.start && m.end && m.date >= '2026-03-09' && m.date <= '2026-03-15')).toBe(true)
    expect(list.filter((m) => m.date === '2026-03-09' && m.start < '18:00' && m.end > '07:00' && m.end !== '00:00')).toEqual([])
    expect(new Set(list.map((m) => `${m.taskId}|${m.date}`)).size).toBe(list.length)
  })
})
