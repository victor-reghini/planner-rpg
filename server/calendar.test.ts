import { describe, expect, it, vi } from 'vitest'
import { handleCalendar, isFeedUrl, type CalendarDeps } from './calendar'
import { parseFeed } from './ical'

const URL_OK = 'https://calendar.google.com/calendar/ical/ana%40exemplo.com/private-abc/basic.ics'
const event = (...lines: string[]) => ['BEGIN:VEVENT', ...lines, 'END:VEVENT']
const FEED = [
  'BEGIN:VCALENDAR', 'VERSION:2.0', 'X-WR-CALNAME:ana@exemplo.com',
  'BEGIN:VTIMEZONE', 'TZID:America/Sao_Paulo', 'BEGIN:STANDARD', 'DTSTART:19700101T000000', 'TZOFFSETFROM:-0300', 'TZOFFSETTO:-0300', 'END:STANDARD', 'END:VTIMEZONE',
  ...event('UID:utc', 'SUMMARY:Reunião em UTC', 'DTSTART:20260310T130000Z', 'DTEND:20260310T140000Z'),
  // toda terça desde 2024: a de 17/03 foi cancelada e a de 24/03 mudou para quarta
  ...event('UID:aula', 'SUMMARY:Aula', 'DTSTART;TZID=America/Sao_Paulo:20240102T190000', 'DTEND;TZID=America/Sao_Paulo:20240102T200000', 'RRULE:FREQ=WEEKLY;BYDAY=TU', 'EXDATE;TZID=America/Sao_Paulo:20260317T190000'),
  ...event('UID:aula', 'SUMMARY:Aula remarcada', 'RECURRENCE-ID;TZID=America/Sao_Paulo:20260324T190000', 'DTSTART;TZID=America/Sao_Paulo:20260325T180000', 'DTEND;TZID=America/Sao_Paulo:20260325T190000'),
  ...event('UID:viagem', 'SUMMARY:Viagem', 'DTSTART;VALUE=DATE:20260312', 'DTEND;VALUE=DATE:20260314'),
  ...event('UID:noite', 'SUMMARY:Plantão', 'DTSTART;TZID=America/Sao_Paulo:20260315T220000', 'DTEND;TZID=America/Sao_Paulo:20260316T020000'),
  ...event('UID:livre', 'SUMMARY:Lembrete', 'TRANSP:TRANSPARENT', 'DTSTART:20260311T130000Z', 'DTEND:20260311T140000Z'),
  ...event('UID:recusado', 'SUMMARY:Recusado', 'ATTENDEE;PARTSTAT=DECLINED:mailto:ana@exemplo.com', 'DTSTART:20260311T150000Z', 'DTEND:20260311T160000Z'),
  'END:VCALENDAR',
].join('\r\n')

const range = { from: '2026-03-09', to: '2026-03-31', timeZone: 'America/Sao_Paulo' }
const lines = (w = range) => parseFeed(FEED, w).events.map((e) => `${e.date} ${e.start}-${e.end} ${e.title}`)

describe('feed iCal', () => {
  it('converte para o fuso pedido, repete, respeita exceções e ignora o que não ocupa tempo', () => {
    expect(lines()).toEqual([
      '2026-03-10 10:00-11:00 Reunião em UTC',
      '2026-03-10 19:00-20:00 Aula',
      '2026-03-12 00:00-23:59 Viagem',
      '2026-03-13 00:00-23:59 Viagem',
      '2026-03-15 22:00-23:59 Plantão',
      '2026-03-16 00:00-02:00 Plantão',
      '2026-03-25 18:00-19:00 Aula remarcada',
      '2026-03-31 19:00-20:00 Aula',
    ])
    expect(lines({ ...range, timeZone: 'Europe/Lisbon' })[0]).toBe('2026-03-10 13:00-14:00 Reunião em UTC')
    expect(parseFeed(FEED, range).name).toBe('ana@exemplo.com')
  })
})

describe('API de agendas', () => {
  const fetcher = vi.fn(async () => new Response(FEED))
  const deps: CalendarDeps = { allowed: '*', verify: async (uid) => ({ uid, emailVerified: true }), fetch: fetcher as unknown as typeof fetch }
  const call = (body: unknown, token: string | null = 'ana') =>
    handleCalendar(new Request('http://x/api/calendar', { method: 'POST', headers: token ? { Authorization: `Bearer ${token}` } : {}, body: JSON.stringify(body) }), deps)

  it('só lê endereços iCal do Google, com login', async () => {
    expect(isFeedUrl(URL_OK)).toBe(true)
    for (const bad of ['http://calendar.google.com/calendar/ical/a/b.ics', 'https://calendar.google.com.evil.com/calendar/ical/a.ics', 'https://evil.com/calendar/ical/a.ics', 'https://calendar.google.com@evil.com/calendar/ical/a.ics', 'https://calendar.google.com/url?q=x.ics', 'file:///etc/passwd'])
      expect(isFeedUrl(bad), bad).toBe(false)
    expect((await call({ url: 'https://evil.com/a.ics', ...range })).status).toBe(400)
    expect((await call({ url: URL_OK, ...range }, null)).status).toBe(401)
    expect((await call({ url: URL_OK, ...range, to: '2030-01-01' })).status).toBe(400)
    expect((await call({ url: URL_OK, ...range, timeZone: 'Marte/Base' })).status).toBe(400)
    expect(fetcher).not.toHaveBeenCalled()
    expect((await (await call({ url: URL_OK, ...range })).json()).events).toHaveLength(8)
    expect(fetcher).toHaveBeenCalledWith(URL_OK, expect.objectContaining({ redirect: 'error' }))
  })

  it('explica a falha sem repetir o endereço secreto', async () => {
    fetcher.mockResolvedValueOnce(new Response('', { status: 404 }))
    const res = await call({ url: URL_OK, ...range })
    expect([res.status, await res.json()]).toEqual([502, { error: 'agenda-nao-encontrada' }])
    fetcher.mockResolvedValueOnce(new Response('<html>'))
    expect(await (await call({ url: URL_OK, ...range })).json()).toEqual({ error: 'agenda-invalida' })
  })
})
