// Importador de calendário .ics (Google Agenda, Outlook, Apple).
// Cobre eventos simples e repetições diárias/semanais; mensais e anuais entram só na primeira data.
import { addDays, toHHMM, toKey, weekStart, weekday } from './dates'
import type { CalEvent } from './types'

const DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA']

interface Prop {
  value: string
  params: string
}

interface Stamp {
  date: string
  minutes: number | null // null = dia inteiro
}

function parseStamp(p: Prop): Stamp | null {
  const m = p.value.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})\d{2}(Z)?)?/)
  if (!m) return null
  const [, y, mo, d, h, mi, z] = m
  if (h === undefined) return { date: `${y}-${mo}-${d}`, minutes: null }
  // 'Z' é UTC; com TZID assumimos o fuso do aparelho
  const dt = z ? new Date(Date.UTC(+y!, +mo! - 1, +d!, +h, +mi!)) : new Date(+y!, +mo! - 1, +d!, +h, +mi!)
  return { date: toKey(dt), minutes: dt.getHours() * 60 + dt.getMinutes() }
}

const unescapeText = (s: string) => s.replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1')

function occurrences(start: string, rule: string, from: string, to: string): string[] {
  const parts = Object.fromEntries(rule.split(';').map((p) => p.split('='))) as Record<string, string>
  if (parts.FREQ !== 'DAILY' && parts.FREQ !== 'WEEKLY') return [start]
  const interval = Number(parts.INTERVAL ?? 1)
  const count = parts.COUNT ? Number(parts.COUNT) : Infinity
  const until = parts.UNTIL
    ? (parseStamp({ value: parts.UNTIL, params: '' })?.date ?? to)
    : to
  const byDay = parts.BYDAY?.split(',').map((d) => DAYS.indexOf(d.slice(-2))) ?? [weekday(start)]
  const out: string[] = []
  let seen = 0
  const startWeek = weekStart(start)
  for (let day = start, i = 0; day <= to && day <= until && seen < count; day = addDays(start, ++i)) {
    let hit: boolean
    if (parts.FREQ === 'DAILY') {
      hit = i % interval === 0 && (!parts.BYDAY || byDay.includes(weekday(day)))
    } else {
      const weeks = Math.round((Date.parse(weekStart(day)) - Date.parse(startWeek)) / (7 * 86_400_000))
      hit = weeks % interval === 0 && byDay.includes(weekday(day))
    }
    if (!hit) continue
    seen++
    if (day >= from) out.push(day)
  }
  return out
}

export function parseIcs(text: string, from: string, to: string): CalEvent[] {
  const lines = text.replace(/\r\n/g, '\n').replace(/\n[ \t]/g, '').split('\n')
  const blocks: Map<string, Prop[]>[] = []
  let current: Map<string, Prop[]> | null = null
  let nested = 0
  for (const line of lines) {
    if (line === 'BEGIN:VEVENT') current = new Map()
    else if (line === 'END:VEVENT') {
      if (current) blocks.push(current)
      current = null
    } else if (current && line.startsWith('BEGIN:')) nested++
    else if (current && line.startsWith('END:')) nested--
    else if (current && !nested) {
      const m = line.match(/^([A-Z-]+)((?:;[^:]*)?):(.*)$/)
      if (!m) continue
      const list = current.get(m[1]!) ?? []
      list.push({ params: m[2]!, value: m[3]! })
      current.set(m[1]!, list)
    }
  }

  const get = (b: Map<string, Prop[]>, k: string) => b.get(k)?.[0]
  // instâncias alteradas de uma série substituem a ocorrência original
  const overridden = new Set(
    blocks.flatMap((b) => {
      const rid = get(b, 'RECURRENCE-ID')
      const stamp = rid && parseStamp(rid)
      return stamp ? [`${get(b, 'UID')?.value}|${stamp.date}`] : []
    }),
  )

  const events: CalEvent[] = []
  blocks.forEach((b, index) => {
    if (get(b, 'STATUS')?.value === 'CANCELLED' || get(b, 'TRANSP')?.value === 'TRANSPARENT') return
    const startProp = get(b, 'DTSTART')
    const start = startProp && parseStamp(startProp)
    if (!start) return
    const endProp = get(b, 'DTEND')
    const end = endProp ? parseStamp(endProp) : null
    const title = unescapeText(get(b, 'SUMMARY')?.value ?? 'Sem título')
    const uid = get(b, 'UID')?.value ?? `ev${index}`
    const rule = get(b, 'RRULE')?.value
    const excluded = new Set(
      (b.get('EXDATE') ?? []).flatMap((p) =>
        p.value.split(',').map((v) => parseStamp({ value: v, params: p.params })?.date),
      ),
    )
    const allDay = start.minutes === null
    const startMin = start.minutes ?? 0
    let endMin = end?.minutes ?? startMin + 60
    if (end && end.date > start.date) endMin = 1439 // cruza a meia-noite

    const dates = rule ? occurrences(start.date, rule, from, to) : [start.date]
    for (const date of dates) {
      if (date < from || date > to || excluded.has(date)) continue
      if (rule && overridden.has(`${uid}|${date}`)) continue
      events.push({
        id: `ics-${uid}-${date}`,
        title,
        date,
        start: allDay ? '00:00' : toHHMM(startMin),
        end: allDay ? '23:59' : toHHMM(Math.min(endMin, 1439)),
        allDay,
        source: 'ics',
      })
    }
  })
  return events
}
