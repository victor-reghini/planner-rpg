// Lê um feed iCal (Google Agenda) e devolve os compromissos da janela, no fuso de quem pediu.
import ICAL from 'ical.js'

export interface FeedEvent {
  uid: string
  title: string
  date: string
  start: string
  end: string
  allDay?: boolean
}

export interface Window {
  from: string
  to: string
  timeZone: string
}

const MAX_STEPS = 20_000
const MAX_EVENTS = 2_000
const pad = (n: number) => String(n).padStart(2, '0')

interface Stamp {
  date: string
  time: string
}

const nextDay = (date: string) => new Date(Date.parse(`${date}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10)

function clock(timeZone: string) {
  const format = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  return (t: ICAL.Time): Stamp => {
    // dia inteiro e horário "flutuante" valem como estão escritos
    if (t.isDate || t.zone.tzid === 'floating') return { date: `${t.year}-${pad(t.month)}-${pad(t.day)}`, time: `${pad(t.hour)}:${pad(t.minute)}` }
    const p = Object.fromEntries(format.formatToParts(t.toJSDate()).map((x) => [x.type, x.value]))
    return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` }
  }
}

export function parseFeed(text: string, { from, to, timeZone }: Window): { name: string; events: FeedEvent[] } {
  const root = new ICAL.Component(ICAL.parse(text) as unknown[])
  if (root.name !== 'vcalendar') throw new Error('não é um calendário')
  for (const zone of root.getAllSubcomponents('vtimezone')) ICAL.TimezoneService.register(zone)
  const name = String(root.getFirstPropertyValue('x-wr-calname') ?? 'Agenda')
  const owner = `mailto:${name}`.toLowerCase()
  const local = clock(timeZone)
  const events: FeedEvent[] = []

  /** quem não deve ocupar tempo: cancelado, marcado como "livre" ou recusado pelo dono da agenda */
  const ignored = (c: ICAL.Component) =>
    c.getFirstPropertyValue('status') === 'CANCELLED' ||
    c.getFirstPropertyValue('transp') === 'TRANSPARENT' ||
    c.getAllProperties('attendee').some((a) => String(a.getFirstValue()).toLowerCase() === owner && a.getParameter('partstat') === 'DECLINED')

  const add = (item: ICAL.Event, startTime: ICAL.Time, endTime: ICAL.Time) => {
    if (ignored(item.component)) return
    const start = local(startTime)
    const end = local(endTime)
    const uid = item.uid || item.summary || 'evento'
    const title = item.summary || 'Sem título'
    // o fim de um evento de dia inteiro é o dia seguinte; um fim às 00:00 também não ocupa esse dia
    const last = (startTime.isDate || end.time === '00:00') && end.date > start.date
    for (let date = start.date; date <= end.date && date <= to && events.length < MAX_EVENTS; date = nextDay(date)) {
      if (last && date === end.date) break
      if (date < from) continue
      if (startTime.isDate) events.push({ uid, title, date, start: '00:00', end: '23:59', allDay: true })
      else {
        const s = date === start.date ? start.time : '00:00'
        const e = date === end.date ? end.time : '23:59'
        events.push({ uid, title, date, start: s, end: e > s ? e : s })
      }
    }
  }

  const byUid = new Map<string, ICAL.Component[]>()
  root.getAllSubcomponents('vevent').forEach((c, i) => {
    const uid = String(c.getFirstPropertyValue('uid') ?? i)
    byUid.set(uid, [...(byUid.get(uid) ?? []), c])
  })

  for (const parts of byUid.values()) {
    const changed = parts.filter((c) => c.hasProperty('recurrence-id'))
    // ocorrências alteradas entram pela própria data, mesmo que tenham sido movidas de longe
    for (const c of changed) {
      const item = new ICAL.Event(c)
      if (item.startDate) add(item, item.startDate, item.endDate)
    }
    const replaced = new Set(changed.map((c) => local(c.getFirstPropertyValue('recurrence-id') as ICAL.Time)).map((s) => `${s.date} ${s.time}`))
    for (const c of parts.filter((x) => !x.hasProperty('recurrence-id'))) {
      const item = new ICAL.Event(c, { exceptions: [] })
      if (!item.startDate) continue
      if (!item.isRecurring()) {
        add(item, item.startDate, item.endDate)
        continue
      }
      const length = item.duration
      const it = item.iterator()
      for (let i = 0; i < MAX_STEPS; i++) {
        const next = it.next()
        if (!next) break
        const at = local(next)
        if (at.date > to) break
        if (replaced.has(`${at.date} ${at.time}`)) continue
        const end = next.clone()
        end.addDuration(length)
        add(item, next, end)
      }
    }
  }

  events.sort((a, b) => `${a.date}${a.start}${a.uid}`.localeCompare(`${b.date}${b.start}${b.uid}`))
  return { name, events }
}
