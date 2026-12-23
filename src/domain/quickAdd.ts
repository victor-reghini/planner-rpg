// Campo único do "Hoje": entende água, sono, gasto, compromisso e tarefa em frases curtas.
import { addDays, toHHMM, toKey, weekday } from './dates'
import type { AppData, Metric } from './types'

export type Quick =
  | { kind: 'agua'; ml: number }
  | { kind: 'sono'; hours: number }
  | { kind: 'gasto'; description: string; amount: number }
  | { kind: 'evento'; title: string; date: string; start: string; end: string }
  | { kind: 'tarefa'; title: string; due?: string }

const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const num = (s: string) => Number(s.replace(',', '.'))
const WEEKDAYS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sab']

export function parseQuick(text: string, today: string): Quick | null {
  const input = text.trim().replace(/\s+/g, ' ')
  if (!input) return null
  const flat = plain(input)

  let m = flat.match(/^(?:bebi )?agua \+?(\d+) ?(ml|l)?$/) ?? flat.match(/^(\d+) ?(ml) (?:de )?agua$/)
  if (m) return { kind: 'agua', ml: Number(m[1]) * (m[2] === 'l' ? 1000 : 1) }

  m = flat.match(/^dormi (\d+(?:[.,]\d+)?) ?(?:h|horas)?$/)
  if (m && num(m[1]!) <= 24) return { kind: 'sono', hours: num(m[1]!) }

  // gasto só com um sinal claro de dinheiro: "gastei", "r$" ou centavos
  m = input.match(/^(gastei )?(.*?) ?(r\$ ?)?(\d+(?:,\d{1,2})?)( reais)?(?: (?:no|na|em|com) (.+))?$/i)
  if (m && (m[1] || m[3] || m[5] || m[4]!.includes(','))) {
    const description = (m[6] ?? m[2])!.trim()
    if (num(m[4]!) > 0) return { kind: 'gasto', description: description || 'gasto', amount: num(m[4]!) }
  }

  let rest = input
  const take = (pattern: RegExp) => {
    // procura no texto sem acentos e recorta o mesmo trecho do original
    const found = plain(rest).match(pattern)
    if (!found) return null
    rest = (rest.slice(0, found.index) + rest.slice(found.index! + found[0].length)).replace(/\s+/g, ' ').trim()
    return found
  }

  let date: string | undefined
  const rel = take(/(?:^| )(hoje|amanha)(?= |$)/)
  if (rel) date = rel[1] === 'hoje' ? today : addDays(today, 1)
  const day = !date && take(/(?:^| )(dom|seg|ter|qua|qui|sex|sab)(?:unda|ca|rta|nta|ta|ado|ingo)?(?:-feira)?(?= |$)/)
  if (day) date = addDays(today, (WEEKDAYS.indexOf(day[1]!) - weekday(today) + 7) % 7 || 7)
  const full = !date && take(/(?:^| )(\d{1,2})\/(\d{1,2})(?= |$)/)
  if (full) {
    const year = Number(today.slice(0, 4))
    const make = (y: number) => new Date(y, Number(full[2]) - 1, Number(full[1]), 12)
    const candidate = make(year)
    if (candidate.getMonth() === Number(full[2]) - 1) date = toKey(candidate) < today ? toKey(make(year + 1)) : toKey(candidate)
  }

  const time = take(/(?:^| )(?:as )?([01]?\d|2[0-3])(?:h([0-5]\d)?|:([0-5]\d))(?= |$)/)
  const title = rest || input
  if (time) {
    const start = Number(time[1]) * 60 + Number(time[2] ?? time[3] ?? 0)
    return { kind: 'evento', title, date: date ?? today, start: toHHMM(start), end: toHHMM(Math.min(start + 60, 1439)) }
  }
  return { kind: 'tarefa', title, due: date }
}

export function applyQuick(data: AppData, q: Quick, today: string, id: string): AppData {
  const metric = (change: (m: Metric) => Metric) => {
    const current = data.metrics.find((m) => m.date === today) ?? { date: today }
    return { ...data, metrics: [...data.metrics.filter((m) => m.date !== today), change(current)].sort((a, b) => a.date.localeCompare(b.date)) }
  }
  switch (q.kind) {
    case 'agua':
      return metric((m) => ({ ...m, waterMl: (m.waterMl ?? 0) + q.ml }))
    case 'sono':
      return metric((m) => ({ ...m, sleepHours: q.hours }))
    case 'gasto':
      return { ...data, transactions: [...data.transactions, { id, date: today, amount: -q.amount, category: 'outros', description: q.description }] }
    case 'evento':
      return { ...data, events: [...data.events, { id, title: q.title, date: q.date, start: q.start, end: q.end, source: 'manual' }] }
    case 'tarefa':
      return {
        ...data,
        tasks: [...data.tasks, { id, title: q.title, area: 'profissional', minutes: 30, difficulty: 'facil', priority: 2, period: 'qualquer', createdAt: today, recurrence: { kind: 'unica', due: q.due } }],
      }
  }
}
