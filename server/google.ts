// Google Agenda por OAuth: conectar, ler os compromissos, escrever as missões e desconectar.
// O token de acesso permanente fica cifrado no banco e nunca chega ao navegador.
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { authorize, reply, type Deps, type Query } from './state'

export interface GoogleDeps extends Deps {
  fetch: typeof fetch
  clientId: string
  clientSecret: string
}

const API = 'https://www.googleapis.com/calendar/v3'
const TOKEN_URL = 'https://oauth2.googleapis.com/token'
/** ler e escrever eventos, criar uma agenda própria para as missões e listar as agendas */
export const CALENDAR_SCOPES = [
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/calendar.app.created',
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
]
const DAY = /^\d{4}-\d{2}-\d{2}$/
const MAX_CALENDARS = 25
const MAX_PAGES = 4
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/
/** agenda criada pelo app; a descrição é a marca que permite reconhecê-la depois de reconectar */
export const MISSION_CALENDAR = 'Planner RPG'
export const MISSION_MARKER = 'Missões criadas pelo Planner RPG. Os eventos desta agenda são atualizados pelo app.'

export async function ensureGoogleSchema(query: Query) {
  await query(`create table if not exists google_account (
    user_id       text primary key,
    email         text not null,
    refresh_token text not null,
    updated_at    timestamptz not null default now()
  )`)
  await query('alter table google_account add column if not exists mission_calendar_id text')
}

// ---------- segredos derivados do client secret ----------

const key = (purpose: string, secret: string) => createHash('sha256').update(`${purpose}:${secret}`).digest()

export function seal(value: string, secret: string): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key('token', secret), iv)
  const body = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()])
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64')
}

export function open(sealed: string, secret: string): string {
  const raw = Buffer.from(sealed, 'base64')
  const decipher = createDecipheriv('aes-256-gcm', key('token', secret), raw.subarray(0, 12))
  decipher.setAuthTag(raw.subarray(12, 28))
  return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8')
}

interface State {
  uid: string
  email: string
  exp: number
}

const sign = (payload: string, secret: string) => createHmac('sha256', key('state', secret)).update(payload).digest('base64url')

export function makeState(state: State, secret: string): string {
  const payload = Buffer.from(JSON.stringify(state)).toString('base64url')
  return `${payload}.${sign(payload, secret)}`
}

export function readState(value: string, secret: string): State | null {
  const [payload, mac] = value.split('.')
  if (!payload || !mac) return null
  const expected = sign(payload, secret)
  if (mac.length !== expected.length || !timingSafeEqual(Buffer.from(mac), Buffer.from(expected))) return null
  const state = JSON.parse(Buffer.from(payload, 'base64url').toString()) as State
  return state.exp > Date.now() ? state : null
}

// ---------- OAuth ----------

const redirectUri = (req: Request) => `${new URL(req.url).origin}/api/google/callback`

const form = (deps: GoogleDeps, url: string, body: Record<string, string>) =>
  deps.fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body).toString(), signal: AbortSignal.timeout(8000) })

/** revogar é uma cortesia: falhar não impede de desconectar */
const revoke = (deps: GoogleDeps, token: string) => form(deps, 'https://oauth2.googleapis.com/revoke', { token }).catch(() => null)

async function connect(req: Request, deps: GoogleDeps) {
  const who = await authorize(req, deps)
  if (who instanceof Response) return who
  if (!who.email || !who.emailVerified) return reply(403, { error: 'sem-email' })
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth')
  url.search = new URLSearchParams({
    client_id: deps.clientId,
    redirect_uri: redirectUri(req),
    response_type: 'code',
    scope: ['openid', 'email', ...CALENDAR_SCOPES].join(' '),
    access_type: 'offline',
    prompt: 'consent',
    login_hint: who.email,
    state: makeState({ uid: who.uid, email: who.email.toLowerCase(), exp: Date.now() + 10 * 60_000 }, deps.clientSecret),
  }).toString()
  return reply(200, { url: url.toString() })
}

async function callback(req: Request, deps: GoogleDeps) {
  const params = new URL(req.url).searchParams
  const back = (result: string) => new Response(null, { status: 302, headers: { Location: `/?google=${result}#agenda`, 'Cache-Control': 'no-store' } })

  if (params.get('error')) return back('negado')
  const state = readState(params.get('state') ?? '', deps.clientSecret)
  const code = params.get('code')
  if (!state || !code) return back('expirou')

  const res = await form(deps, TOKEN_URL, { code, client_id: deps.clientId, client_secret: deps.clientSecret, redirect_uri: redirectUri(req), grant_type: 'authorization_code' })
  if (!res.ok) return back('falha')
  const tokens = (await res.json()) as { refresh_token?: string; scope?: string; id_token?: string }
  if (!tokens.refresh_token) return back('falha')

  // o id_token veio direto do Google nesta resposta, por TLS
  const identity = JSON.parse(Buffer.from(tokens.id_token?.split('.')[1] ?? '', 'base64url').toString() || '{}') as { email?: string; email_verified?: boolean }
  // só a própria conta: impede que um link de autorização ligue a agenda de outra pessoa a este usuário
  if (!identity.email_verified || identity.email?.toLowerCase() !== state.email) {
    await revoke(deps, tokens.refresh_token)
    return back('outra-conta')
  }
  const granted = (tokens.scope ?? '').split(' ')
  if (!CALENDAR_SCOPES.every((s) => granted.includes(s))) {
    await revoke(deps, tokens.refresh_token)
    return back('permissao-incompleta')
  }
  await deps.query(
    `insert into google_account (user_id, email, refresh_token) values ($1, $2, $3)
     on conflict (user_id) do update set email = $2, refresh_token = $3, updated_at = now()`,
    [state.uid, state.email, seal(tokens.refresh_token, deps.clientSecret)],
  )
  return back('ok')
}

// ---------- leitura da agenda ----------

export interface GoogleEvent {
  uid: string
  title: string
  date: string
  start: string
  end: string
  allDay?: boolean
}

interface ApiEvent {
  id: string
  iCalUID?: string
  summary?: string
  status?: string
  transparency?: string
  eventType?: string
  attendees?: { self?: boolean; responseStatus?: string }[]
  start?: { date?: string; dateTime?: string }
  end?: { date?: string; dateTime?: string }
}

interface Range {
  from: string
  to: string
  timeZone: string
}

const nextDay = (date: string) => new Date(Date.parse(`${date}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10)

export function toEvents(items: ApiEvent[], { from, to, timeZone }: Range): GoogleEvent[] {
  const format = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  const local = (instant: string) => {
    const p = Object.fromEntries(format.formatToParts(new Date(instant)).map((x) => [x.type, x.value]))
    return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` }
  }
  const events: GoogleEvent[] = []
  for (const e of items) {
    // não ocupam tempo: cancelado, marcado como "livre", local de trabalho e convite recusado
    if (e.status === 'cancelled' || e.transparency === 'transparent' || e.eventType === 'workingLocation') continue
    if (e.attendees?.some((a) => a.self && a.responseStatus === 'declined')) continue
    const uid = e.iCalUID ?? e.id
    const title = e.summary ?? 'Sem título'
    if (e.start?.date && e.end?.date) {
      // o fim de um evento de dia inteiro é o dia seguinte
      for (let date = e.start.date; date < e.end.date && date <= to; date = nextDay(date))
        if (date >= from) events.push({ uid, title, date, start: '00:00', end: '23:59', allDay: true })
    } else if (e.start?.dateTime && e.end?.dateTime) {
      const start = local(e.start.dateTime)
      const end = local(e.end.dateTime)
      for (let date = start.date; date <= end.date && date <= to; date = nextDay(date)) {
        if (date < from || (date === end.date && date > start.date && end.time === '00:00')) continue
        const s = date === start.date ? start.time : '00:00'
        const f = date === end.date ? end.time : '23:59'
        events.push({ uid, title, date, start: s, end: f > s ? f : s })
      }
    }
  }
  return events
}

interface Session {
  email: string
  missionCalendar: string | null
  call(path: string, init?: { method?: string; params?: Record<string, string>; body?: unknown }): Promise<Response>
}

/** acesso à conta Google do usuário, ou a resposta a devolver */
async function session(deps: GoogleDeps, uid: string): Promise<Session | Response> {
  const [row] = await deps.query('select email, refresh_token, mission_calendar_id from google_account where user_id = $1', [uid])
  if (!row) return reply(200, { connected: false })

  const lost = async () => {
    await deps.query('delete from google_account where user_id = $1', [uid])
    return reply(200, { connected: false, expired: true })
  }
  let refresh: string
  try {
    refresh = open(String(row.refresh_token), deps.clientSecret)
  } catch {
    return lost() // o client secret mudou: é preciso conectar de novo
  }
  const res = await form(deps, TOKEN_URL, { client_id: deps.clientId, client_secret: deps.clientSecret, refresh_token: refresh, grant_type: 'refresh_token' })
  if (!res.ok) {
    const { error } = (await res.json().catch(() => ({}))) as { error?: string }
    return error === 'invalid_grant' ? lost() : reply(502, { error: 'google-fora' })
  }
  const { access_token } = (await res.json()) as { access_token: string }
  return {
    email: String(row.email),
    missionCalendar: row.mission_calendar_id ? String(row.mission_calendar_id) : null,
    call: (path, { method = 'GET', params, body } = {}) =>
      deps.fetch(`${API}${path}${params ? `?${new URLSearchParams(params)}` : ''}`, {
        method,
        headers: { Authorization: `Bearer ${access_token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(8000),
      }),
  }
}

async function getJson(google: Session, path: string, params: Record<string, string>) {
  const res = await google.call(path, { params })
  if (!res.ok) throw new Error(`Google Agenda respondeu ${res.status}`)
  return res.json() as Promise<{ items?: unknown[]; nextPageToken?: string }>
}

interface ApiCalendar {
  id: string
  summary?: string
  summaryOverride?: string
  description?: string
  primary?: boolean
  selected?: boolean
  accessRole?: string
}

const calendarList = async (google: Session) => ((await getJson(google, '/users/me/calendarList', { maxResults: '250' })).items ?? []) as ApiCalendar[]

const margin = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString()

const validTimeZone = (timeZone: unknown): timeZone is string => {
  if (typeof timeZone !== 'string') return false
  try {
    new Intl.DateTimeFormat('pt-BR', { timeZone })
    return true
  } catch {
    return false
  }
}

const validRange = (from: unknown, to: unknown, maxDays: number): boolean =>
  typeof from === 'string' && typeof to === 'string' && DAY.test(from) && DAY.test(to) && Date.parse(to) - Date.parse(from) <= maxDays * 86_400_000

async function readBody<T>(req: Request): Promise<T | null> {
  try {
    return (JSON.parse(await req.text()) ?? {}) as T
  } catch {
    return null
  }
}

async function events(req: Request, deps: GoogleDeps) {
  const who = await authorize(req, deps)
  if (who instanceof Response) return who

  const body = await readBody<{ from?: unknown; to?: unknown; timeZone?: unknown; skip?: unknown }>(req)
  if (!body) return reply(400, { error: 'json' })
  const { from, to, timeZone } = body
  if (!validRange(from, to, 120) || !validTimeZone(timeZone)) return reply(400, { error: 'formato' })
  const skip = Array.isArray(body.skip) ? body.skip.map(String) : []

  const google = await session(deps, who.uid)
  if (google instanceof Response) return google

  let list: ApiCalendar[]
  try {
    list = await calendarList(google)
  } catch {
    return reply(502, { error: 'google-fora' })
  }
  // as marcadas no Google Agenda, com a principal primeiro; a agenda das missões fica de fora para elas não contarem como compromisso
  const calendars = list
    .filter((c) => (c.primary || c.selected) && c.id !== google.missionCalendar && c.description !== MISSION_MARKER)
    .sort((a, b) => Number(!!b.primary) - Number(!!a.primary))
    .slice(0, MAX_CALENDARS)
  const range = { from: from as string, to: to as string, timeZone }
  const failed = new Set<string>()

  const found = await Promise.all(
    calendars.filter((c) => !skip.includes(c.id)).map(async (c) => {
      const items: ApiEvent[] = []
      try {
        let page: string | undefined
        for (let i = 0; i < MAX_PAGES; i++) {
          const data = await getJson(google, `/calendars/${encodeURIComponent(c.id)}/events`, {
            singleEvents: 'true', maxResults: '500', timeMin: margin(range.from, -1), timeMax: margin(range.to, 2), ...(page ? { pageToken: page } : {}),
          })
          items.push(...((data.items ?? []) as ApiEvent[]))
          page = data.nextPageToken
          if (!page) break
        }
      } catch {
        failed.add(c.id)
      }
      return toEvents(items, range)
    }),
  )

  // um convite pode aparecer em mais de uma agenda
  const unique = new Map(found.flat().map((e) => [`${e.uid}|${e.date}|${e.start}`, e]))
  return reply(200, {
    connected: true,
    email: google.email,
    missions: !!google.missionCalendar,
    calendars: calendars.map((c) => ({ id: c.id, name: c.summaryOverride ?? c.summary ?? c.id, primary: !!c.primary, failed: failed.has(c.id) })),
    events: [...unique.values()].sort((a, b) => `${a.date}${a.start}${a.uid}`.localeCompare(`${b.date}${b.start}${b.uid}`)),
  })
}

// ---------- escrita das missões ----------

export interface MissionEvent {
  taskId: string
  date: string
  start: string
  end: string
  title: string
  done: boolean
  details: string
}

const isMission = (m: MissionEvent, from: string, to: string) =>
  !!m && typeof m.taskId === 'string' && m.taskId.length <= 100 && typeof m.date === 'string' && DAY.test(m.date) && m.date >= from && m.date <= to &&
  HHMM.test(m.start) && HHMM.test(m.end) && typeof m.title === 'string' && m.title.length <= 300 && typeof m.done === 'boolean' &&
  typeof m.details === 'string' && m.details.length <= 500

const sha = (value: string) => createHash('sha256').update(value).digest('hex')

/** o id é o mesmo para a mesma missão no mesmo dia: reenviar atualiza em vez de duplicar */
function toResource(uid: string, m: MissionEvent, timeZone: string) {
  const resource = {
    id: sha(`${uid}|${m.taskId}|${m.date}`),
    status: 'confirmed',
    summary: m.done ? `✓ ${m.title}` : m.title,
    description: m.details,
    start: { dateTime: `${m.date}T${m.start}:00`, timeZone },
    // uma missão que termina à meia-noite acaba no dia seguinte
    end: { dateTime: `${m.end > m.start ? m.date : nextDay(m.date)}T${m.end}:00`, timeZone },
    // "livre": a missão não impede ninguém de marcar um compromisso por cima
    transparency: 'transparent',
    reminders: { useDefault: false },
  }
  return { ...resource, extendedProperties: { private: { planner: 'mission', date: m.date, hash: sha(JSON.stringify(resource)).slice(0, 16) } } }
}

async function findOrCreateCalendar(google: Session, timeZone: string): Promise<string> {
  const found = (await calendarList(google)).find((c) => c.accessRole === 'owner' && c.description === MISSION_MARKER)
  if (found) return found.id
  const res = await google.call('/calendars', { method: 'POST', body: { summary: MISSION_CALENDAR, description: MISSION_MARKER, timeZone } })
  if (!res.ok) throw new Error(`Google Agenda respondeu ${res.status}`)
  return ((await res.json()) as { id: string }).id
}

interface Stored {
  id: string
  extendedProperties?: { private?: { date?: string; hash?: string } }
}

async function missions(req: Request, deps: GoogleDeps) {
  const who = await authorize(req, deps)
  if (who instanceof Response) return who

  const body = await readBody<{ from?: unknown; to?: unknown; timeZone?: unknown; missions?: unknown; create?: unknown }>(req)
  if (!body) return reply(400, { error: 'json' })
  const { timeZone } = body
  const from = body.from as string
  const to = body.to as string
  const list = body.missions as MissionEvent[]
  if (!validRange(from, to, 14) || !validTimeZone(timeZone) || !Array.isArray(list) || list.length > 150 || !list.every((m) => isMission(m, from, to)))
    return reply(400, { error: 'formato' })

  const google = await session(deps, who.uid)
  if (google instanceof Response) return google
  const setCalendar = (id: string | null) => deps.query('update google_account set mission_calendar_id = $2 where user_id = $1', [who.uid, id])

  try {
    let calendar = google.missionCalendar
    if (!calendar) {
      // só cria a agenda quando a pessoa pediu
      if (body.create !== true) return reply(200, { connected: true, enabled: false })
      calendar = await findOrCreateCalendar(google, timeZone)
      await setCalendar(calendar)
    }
    const path = `/calendars/${encodeURIComponent(calendar)}/events`
    const res = await google.call(path, {
      params: { privateExtendedProperty: 'planner=mission', singleEvents: 'true', maxResults: '500', timeMin: margin(from, -1), timeMax: margin(to, 2) },
    })
    if (res.status === 404 || res.status === 410) {
      // apagada no Google: respeita e para de enviar
      await setCalendar(null)
      return reply(200, { connected: true, enabled: false, removed: true })
    }
    if (!res.ok) return reply(502, { error: 'google-fora' })
    const existing = new Map(((await res.json()) as { items?: Stored[] }).items?.map((e) => [e.id, e]) ?? [])
    const wanted = new Map(list.map((m) => toResource(who.uid, m, timeZone)).map((r) => [r.id, r]))

    const count = { created: 0, updated: 0, deleted: 0, failed: 0 }
    const jobs: (() => Promise<void>)[] = []
    for (const resource of wanted.values()) {
      const old = existing.get(resource.id)
      if (old?.extendedProperties?.private?.hash === resource.extendedProperties.private.hash) continue
      jobs.push(async () => {
        const update = () => google.call(`${path}/${resource.id}`, { method: 'PUT', body: resource })
        let result = old ? await update() : await google.call(path, { method: 'POST', body: resource })
        // o id de um evento apagado continua reservado: atualizar traz ele de volta
        if (!old && result.status === 409) result = await update()
        if (!result.ok) count.failed++
        else count[old ? 'updated' : 'created']++
      })
    }
    for (const old of existing.values()) {
      // só mexe nos dias enviados: o que já passou fica como histórico
      const date = old.extendedProperties?.private?.date
      if (wanted.has(old.id) || !date || date < from || date > to) continue
      jobs.push(async () => {
        const result = await google.call(`${path}/${old.id}`, { method: 'DELETE' })
        if (result.ok || result.status === 404 || result.status === 410) count.deleted++
        else count.failed++
      })
    }
    for (let i = 0; i < jobs.length; i += 5) await Promise.all(jobs.slice(i, i + 5).map((job) => job().catch(() => void count.failed++)))
    return reply(200, { connected: true, enabled: true, ...count })
  } catch (error) {
    console.error(error instanceof Error ? error.message : error)
    return reply(502, { error: 'google-fora' })
  }
}

/** apaga a agenda das missões; false se o Google não deixou */
async function deleteCalendar(google: Session): Promise<boolean> {
  if (!google.missionCalendar) return true
  const res = await google.call(`/calendars/${encodeURIComponent(google.missionCalendar)}`, { method: 'DELETE' })
  return res.ok || res.status === 404 || res.status === 410
}

async function missionsOff(req: Request, deps: GoogleDeps) {
  const who = await authorize(req, deps)
  if (who instanceof Response) return who
  const google = await session(deps, who.uid)
  if (google instanceof Response) return google
  if (!(await deleteCalendar(google).catch(() => false))) return reply(502, { error: 'google-fora' })
  await deps.query('update google_account set mission_calendar_id = null where user_id = $1', [who.uid])
  return reply(200, { connected: true, enabled: false })
}

async function disconnect(req: Request, deps: GoogleDeps) {
  const who = await authorize(req, deps)
  if (who instanceof Response) return who
  const google = await session(deps, who.uid)
  // a agenda das missões sai junto; se o Google falhar, desconecta assim mesmo
  if (!(google instanceof Response)) await deleteCalendar(google).catch(() => false)
  const [row] = await deps.query('delete from google_account where user_id = $1 returning refresh_token', [who.uid])
  if (row) {
    try {
      await revoke(deps, open(String(row.refresh_token), deps.clientSecret))
    } catch {
      // token ilegível: já foi apagado
    }
  }
  return reply(200, { connected: false })
}

export async function handleGoogle(req: Request, deps: GoogleDeps): Promise<Response> {
  const action = new URL(req.url).pathname.split('/').pop()
  if (action === 'callback' && req.method === 'GET') return callback(req, deps)
  if (req.method !== 'POST') return reply(405, { error: 'metodo' })
  if (action === 'connect') return connect(req, deps)
  if (action === 'events') return events(req, deps)
  if (action === 'missions') return missions(req, deps)
  if (action === 'missions-off') return missionsOff(req, deps)
  if (action === 'disconnect') return disconnect(req, deps)
  return reply(404, { error: 'rota' })
}
