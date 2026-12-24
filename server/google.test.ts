import { PGlite } from '@electric-sql/pglite'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { CALENDAR_SCOPES, ensureGoogleSchema, handleGoogle, MISSION_MARKER, makeState, open, readState, seal, toEvents, type GoogleDeps } from './google'

const ORIGIN = 'https://planner.exemplo'
const idToken = (email: string) => `x.${Buffer.from(JSON.stringify({ email, email_verified: true })).toString('base64url')}.y`
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

let deps: GoogleDeps
let google: { account: string; scope: string; revoked: boolean; calls: string[] }
/** a agenda das missões no Google de mentira; apagar um evento reserva o id */
let planner: { exists: boolean; events: Map<string, any> }

beforeEach(async () => {
  const db = new PGlite()
  const query: GoogleDeps['query'] = async (text, params) => (await db.query<Record<string, unknown>>(text, params)).rows
  await ensureGoogleSchema(query)
  google = { account: 'ana@exemplo.com', scope: ['openid', 'email', ...CALENDAR_SCOPES].join(' '), revoked: false, calls: [] }
  planner = { exists: false, events: new Map() }
  const fake = vi.fn(async (input: string | URL, init?: RequestInit) => {
    const url = new URL(String(input))
    google.calls.push(url.pathname)
    const form = new URLSearchParams(String(init?.body ?? ''))
    if (url.pathname === '/token') {
      if (form.get('grant_type') === 'authorization_code') return json({ refresh_token: 'refresh-secreto', scope: google.scope, id_token: idToken(google.account) })
      return google.revoked ? json({ error: 'invalid_grant' }, 400) : json({ access_token: 'acesso' })
    }
    if (url.pathname === '/revoke') return json({})
    const method = init?.method ?? 'GET'
    const mine = planner.exists ? [{ id: 'rpg', summary: 'Planner RPG', description: MISSION_MARKER, accessRole: 'owner', selected: true }] : []
    if (url.pathname.endsWith('/calendarList')) return json({ items: [{ id: 'feriados', summary: 'Feriados', selected: true }, { id: 'ana', summary: 'Ana', primary: true }, { id: 'oculta', summary: 'Oculta' }, ...mine] })
    if (url.pathname.endsWith('/calendars') && method === 'POST') {
      planner.exists = true
      return json({ id: 'rpg' })
    }
    if (url.pathname.endsWith('/calendars/rpg')) {
      planner = { exists: false, events: new Map() }
      return new Response(null, { status: 204 })
    }
    const [, eventId] = url.pathname.match(/\/calendars\/rpg\/events\/?(.*)$/) ?? []
    if (eventId !== undefined) {
      if (!planner.exists) return json({}, 404)
      if (method === 'GET') return json({ items: [...planner.events.values()].filter((e) => e.status !== 'cancelled') })
      if (method === 'DELETE') {
        planner.events.get(eventId).status = 'cancelled'
        return new Response(null, { status: 204 })
      }
      const resource = JSON.parse(String(init!.body))
      if (method === 'POST' && planner.events.has(resource.id)) return json({}, 409)
      planner.events.set(resource.id, resource)
      return json(resource)
    }
    if (url.pathname.includes('/feriados/')) return json({}, 403)
    return json({ items: [{ id: '1', summary: 'Reunião', start: { dateTime: '2026-03-10T13:00:00Z' }, end: { dateTime: '2026-03-10T14:00:00Z' } }] })
  })
  deps = {
    query,
    allowed: 'ana@exemplo.com',
    clientId: 'id',
    clientSecret: 'segredo',
    verify: async (uid) => ({ uid, email: `${uid}@exemplo.com`, emailVerified: true }),
    fetch: fake as unknown as typeof fetch,
  }
})

const post = (action: string, user: string | null = 'ana', body: unknown = {}) =>
  handleGoogle(new Request(`${ORIGIN}/api/google/${action}`, { method: 'POST', headers: user ? { Authorization: `Bearer ${user}` } : {}, body: JSON.stringify(body) }), deps)
const range = { from: '2026-03-09', to: '2026-03-31', timeZone: 'America/Sao_Paulo' }
const events = async (extra = {}) => (await post('events', 'ana', { ...range, ...extra })).json()

async function authorizeAt(state?: string) {
  const url = new URL((await (await post('connect')).json()).url)
  const res = await handleGoogle(new Request(`${ORIGIN}/api/google/callback?code=abc&state=${state ?? url.searchParams.get('state')}`), deps)
  return { url, location: res.headers.get('Location') }
}

describe('conexão com o Google Agenda', () => {
  it('pede leitura e escrita, guarda o acesso cifrado e lê as agendas', async () => {
    expect(await events()).toEqual({ connected: false })
    const { url, location } = await authorizeAt()
    expect(location).toBe('/?google=ok#agenda')
    expect(url.searchParams.get('scope')!.split(' ')).toEqual(expect.arrayContaining(CALENDAR_SCOPES))
    expect([url.searchParams.get('access_type'), url.searchParams.get('redirect_uri')]).toEqual(['offline', `${ORIGIN}/api/google/callback`])

    const [row] = await deps.query('select refresh_token from google_account')
    expect(String(row!.refresh_token)).not.toContain('refresh-secreto')
    expect(open(String(row!.refresh_token), 'segredo')).toBe('refresh-secreto')

    const read = await events()
    expect(read.calendars).toEqual([{ id: 'ana', name: 'Ana', primary: true, failed: false }, { id: 'feriados', name: 'Feriados', primary: false, failed: true }])
    expect(read.events).toEqual([{ uid: '1', title: 'Reunião', date: '2026-03-10', start: '10:00', end: '11:00' }])
    expect((await events({ skip: ['ana'] })).events).toEqual([])
  })

  it('recusa conta diferente, permissão incompleta e estado adulterado', async () => {
    google.account = 'outra@exemplo.com'
    expect((await authorizeAt()).location).toBe('/?google=outra-conta#agenda')
    google.account = 'ana@exemplo.com'
    google.scope = 'openid email'
    expect((await authorizeAt()).location).toBe('/?google=permissao-incompleta#agenda')
    const forged = makeState({ uid: 'ana', email: 'ana@exemplo.com', exp: Date.now() + 1000 }, 'outro-segredo')
    expect((await authorizeAt(forged)).location).toBe('/?google=expirou#agenda')
    expect(await events()).toEqual({ connected: false })
    expect(readState(makeState({ uid: 'a', email: 'a', exp: Date.now() - 1 }, 's'), 's')).toBeNull()
    expect(seal('x', 's')).not.toBe(seal('x', 's'))
  })

  it('exige login, e desconecta quando o acesso é revogado ou pedido', async () => {
    expect((await post('connect', null)).status).toBe(401)
    expect((await post('connect', 'caio')).status).toBe(403)
    await authorizeAt()
    google.revoked = true
    expect(await events()).toEqual({ connected: false, expired: true })
    google.revoked = false
    await authorizeAt()
    expect(await (await post('disconnect')).json()).toEqual({ connected: false })
    expect(google.calls.at(-1)).toBe('/revoke')
    expect(await events()).toEqual({ connected: false })
  })

  it('só conta o que ocupa tempo, no fuso pedido', () => {
    const at = (s: string, e: string) => ({ start: { dateTime: s }, end: { dateTime: e } })
    const items = [
      { id: 'n', summary: 'Plantão', ...at('2026-03-15T22:00:00-03:00', '2026-03-16T02:00:00-03:00') },
      { id: 'v', summary: 'Viagem', start: { date: '2026-03-12' }, end: { date: '2026-03-14' } },
      { id: 'l', transparency: 'transparent', ...at('2026-03-11T10:00:00Z', '2026-03-11T11:00:00Z') },
      { id: 'r', attendees: [{ self: true, responseStatus: 'declined' }], ...at('2026-03-11T10:00:00Z', '2026-03-11T11:00:00Z') },
      { id: 'c', status: 'cancelled', ...at('2026-03-11T10:00:00Z', '2026-03-11T11:00:00Z') },
    ]
    expect(toEvents(items, range).map((e) => `${e.date} ${e.start}-${e.end} ${e.title}`)).toEqual([
      '2026-03-15 22:00-23:59 Plantão',
      '2026-03-16 00:00-02:00 Plantão',
      '2026-03-12 00:00-23:59 Viagem',
      '2026-03-13 00:00-23:59 Viagem',
    ])
  })

  it('mantém as missões numa agenda própria, sem duplicar, e não as lê como compromisso', async () => {
    await authorizeAt()
    const mission = (taskId: string, extra = {}) => ({ taskId, date: '2026-03-10', start: '08:00', end: '08:30', title: taskId, done: false, details: 'd', ...extra })
    const send = async (missions: unknown[], create = false) =>
      (await post('missions', 'ana', { from: '2026-03-10', to: '2026-03-16', timeZone: 'America/Sao_Paulo', missions, create })).json()
    const live = () => [...planner.events.values()].filter((e) => e.status !== 'cancelled').map((e) => e.summary).sort()

    // sem a pessoa pedir, nada é criado
    expect(await send([mission('ler')])).toEqual({ connected: true, enabled: false })
    expect(planner.exists).toBe(false)

    expect(await send([mission('ler'), mission('correr', { start: '23:30', end: '00:00' })], true)).toMatchObject({ enabled: true, created: 2 })
    expect([...planner.events.values()].find((e) => e.summary === 'correr').end.dateTime).toBe('2026-03-11T00:00:00')
    expect((await events()).missions).toBe(true)
    expect((await events()).calendars.map((c: { id: string }) => c.id)).toEqual(['ana', 'feriados'])

    expect(await send([mission('ler'), mission('correr', { start: '23:30', end: '00:00' })])).toMatchObject({ created: 0, updated: 0, deleted: 0 })
    expect(await send([mission('ler', { done: true })])).toMatchObject({ updated: 1, deleted: 1 })
    expect(live()).toEqual(['✓ ler'])
    // uma missão que volta reaproveita o id apagado
    expect(await send([mission('ler', { done: true }), mission('correr')])).toMatchObject({ created: 1, failed: 0 })
    expect(live()).toEqual(['correr', '✓ ler'])
    expect((await post('missions', 'ana', { from: '2026-03-10', to: '2026-03-16', timeZone: 'UTC', missions: [mission('x', { date: '2026-04-01' })] })).status).toBe(400)
  })

  it('para de enviar quando pedem, ou quando a agenda é apagada no Google', async () => {
    await authorizeAt()
    const send = async (create = false) => (await post('missions', 'ana', { from: '2026-03-10', to: '2026-03-16', timeZone: 'UTC', missions: [], create })).json()
    await send(true)
    planner.exists = false
    expect(await send()).toEqual({ connected: true, enabled: false, removed: true })
    expect((await events()).missions).toBe(false)

    await send(true)
    expect(await (await post('missions-off')).json()).toEqual({ connected: true, enabled: false })
    expect(planner.exists).toBe(false)

    await send(true)
    await post('disconnect')
    expect(planner.exists).toBe(false)
  })
})
