// API do planner. Um documento por usuário, com número de revisão para não sobrescrever outro
// aparelho, e as listas de finanças em tabelas (ver server/finance.ts). O app envia só o que mudou.
import { COLLECTIONS, PROTOCOL, rowsOf, withoutRows, type Changes, type Collection } from '../src/cloud/rows'
import type { AppData } from '../src/domain/types'
import type { Identity } from './auth'
import { ensureFinanceSchema, readRows, validChanges, writeStatement } from './finance'

export type Query = (text: string, params?: unknown[]) => Promise<Record<string, unknown>[]>

export interface Deps {
  verify(token: string): Promise<Identity>
  query: Query
  /** e-mails liberados separados por vírgula, ou * para qualquer conta */
  allowed: string
}

const MAX_DOC_BYTES = 1_500_000
/** o limite de corpo das funções da Netlify é 6 MB */
const MAX_BODY_BYTES = 5_000_000
const PAGE = 4000

export async function ensureSchema(query: Query) {
  await query(`create table if not exists app_state (
    user_id    text primary key,
    data       jsonb not null,
    revision   integer not null,
    updated_at timestamptz not null default now()
  )`)
  await query(`create table if not exists app_state_backup (
    user_id  text not null,
    data     jsonb not null,
    saved_at timestamptz not null default now()
  )`)
  await ensureFinanceSchema(query)
}

export const reply = (status: number, body: unknown) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })

export function isAllowed(who: Identity, allowed: string): boolean {
  const list = allowed.split(',').map((e) => e.trim().toLowerCase()).filter(Boolean)
  if (list.includes('*')) return true
  return who.emailVerified && !!who.email && list.includes(who.email.toLowerCase())
}

/** quem está chamando, ou a resposta de recusa */
export async function authorize(req: Request, deps: Pick<Deps, 'verify' | 'allowed'>): Promise<Identity | Response> {
  const token = req.headers.get('Authorization')?.match(/^Bearer (.+)$/)?.[1]
  if (!token) return reply(401, { error: 'sem-login' })
  let who: Identity
  try {
    who = await deps.verify(token)
  } catch {
    return reply(401, { error: 'sessao-invalida' })
  }
  return isAllowed(who, deps.allowed) ? who : reply(403, { error: 'nao-liberado' })
}

/**
 * Documentos gravados antes das tabelas trazem as listas dentro. Na primeira chamada elas passam
 * para as tabelas, sem mudar a revisão (os dados são os mesmos), e o original fica guardado.
 */
async function migrate(query: Query, uid: string) {
  const [old] = await query(
    `select data, revision from app_state where user_id = $1 and data ?| array[${COLLECTIONS.map((c) => `'${c}'`).join(', ')}]`,
    [uid],
  )
  if (!old) return
  const data = old.data as AppData
  await query('insert into app_state_backup (user_id, data) values ($1, $2::jsonb)', [uid, JSON.stringify(data)])
  const changes: Changes = Object.fromEntries(COLLECTIONS.map((c) => [c, { upsert: rowsOf(data, c) ?? [], remove: [] }]))
  const { text, params } = writeStatement(uid, Number(old.revision), JSON.stringify(withoutRows(data)), changes, false)
  await query(text, params)
}

async function get(url: URL, uid: string, query: Query): Promise<Response> {
  const collection = url.searchParams.get('rows') as Collection | null
  if (!collection) {
    await migrate(query, uid)
    const [row] = await query('select data, revision from app_state where user_id = $1', [uid])
    return reply(200, row ? { revision: Number(row.revision), data: row.data } : { revision: 0, data: null })
  }
  if (!COLLECTIONS.includes(collection)) return reply(400, { error: 'formato' })
  const page = await readRows(query, uid, collection, Number(url.searchParams.get('after')) || 0, PAGE)
  // a revisão é lida depois das linhas: se algo mudou no meio, o app percebe e recomeça
  const [row] = await query('select revision from app_state where user_id = $1', [uid])
  return reply(200, { revision: row ? Number(row.revision) : 0, ...page })
}

async function put(req: Request, uid: string, query: Query): Promise<Response> {
  const text = await req.text()
  const bytes = (s: string) => new TextEncoder().encode(s).length
  if (bytes(text) > MAX_BODY_BYTES) return reply(413, { error: 'grande-demais' })
  let body: { protocol?: unknown; revision?: unknown; data?: Record<string, unknown>; changes?: unknown }
  try {
    body = JSON.parse(text)
  } catch {
    return reply(400, { error: 'json' })
  }
  const { protocol, revision, data, changes = {} } = body ?? {}
  if (protocol !== PROTOCOL) return reply(426, { error: 'recarregue' })
  if (!Number.isInteger(revision) || (revision as number) < 0 || data?.version !== 1 || !Array.isArray(data.tasks) || !Array.isArray(data.completions) || !validChanges(changes))
    return reply(400, { error: 'formato' })
  const doc = JSON.stringify(withoutRows(data))
  if (bytes(doc) > MAX_DOC_BYTES) return reply(413, { error: 'grande-demais' })

  await migrate(query, uid)
  const statement = writeStatement(uid, revision as number, doc, changes)
  const [row] = await query(statement.text, statement.params)
  return row ? reply(200, { revision: Number(row.revision) }) : reply(409, { error: 'conflito' })
}

export async function handle(req: Request, deps: Deps): Promise<Response> {
  if (req.method !== 'GET' && req.method !== 'PUT') return reply(405, { error: 'metodo' })

  const who = await authorize(req, deps)
  if (who instanceof Response) return who

  if (req.method === 'PUT') return put(req, who.uid, deps.query)
  const url = new URL(req.url)
  // um app antigo aberto em cache não pode receber o documento sem as finanças: ele as apagaria
  if (url.searchParams.get('v') !== String(PROTOCOL)) return reply(426, { error: 'recarregue' })
  return get(url, who.uid, deps.query)
}
