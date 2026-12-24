// Busca uma agenda pelo endereço secreto: o navegador não consegue (o Google não permite CORS).
import { parseFeed } from './ical'
import { authorize, reply, type Deps } from './state'

const MAX_FEED = 8_000_000
const DAY = /^\d{4}-\d{2}-\d{2}$/

export interface CalendarDeps extends Pick<Deps, 'verify' | 'allowed'> {
  fetch: typeof fetch
}

/** só endereços iCal do Google: a função não pode virar um proxy para qualquer lugar */
export function isFeedUrl(value: string): boolean {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && url.host === 'calendar.google.com' && !url.username && url.pathname.startsWith('/calendar/ical/') && url.pathname.endsWith('.ics')
  } catch {
    return false
  }
}

function isTimeZone(value: unknown): value is string {
  try {
    return typeof value === 'string' && !!new Intl.DateTimeFormat('pt-BR', { timeZone: value })
  } catch {
    return false
  }
}

export async function handleCalendar(req: Request, deps: CalendarDeps): Promise<Response> {
  if (req.method !== 'POST') return reply(405, { error: 'metodo' })
  const who = await authorize(req, deps)
  if (who instanceof Response) return who

  let body: { url?: unknown; timeZone?: unknown; from?: unknown; to?: unknown }
  try {
    body = JSON.parse(await req.text()) ?? {}
  } catch {
    return reply(400, { error: 'json' })
  }
  const { url, timeZone, from, to } = body
  if (typeof url !== 'string' || !isFeedUrl(url)) return reply(400, { error: 'endereco' })
  if (!isTimeZone(timeZone) || typeof from !== 'string' || typeof to !== 'string' || !DAY.test(from) || !DAY.test(to)) return reply(400, { error: 'formato' })
  if (!(Date.parse(to) - Date.parse(from) <= 120 * 86_400_000)) return reply(400, { error: 'formato' })

  // os erros não repetem o endereço, que é secreto
  let text: string
  try {
    const res = await deps.fetch(url, { redirect: 'error', signal: AbortSignal.timeout(8000) })
    if (!res.ok) return reply(502, { error: res.status === 404 ? 'agenda-nao-encontrada' : 'agenda-fora' })
    text = await res.text()
  } catch {
    return reply(502, { error: 'agenda-fora' })
  }
  if (text.length > MAX_FEED) return reply(502, { error: 'agenda-grande' })
  try {
    return reply(200, parseFeed(text, { from, to, timeZone }))
  } catch {
    return reply(502, { error: 'agenda-invalida' })
  }
}
