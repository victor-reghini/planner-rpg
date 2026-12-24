// API do planner: um documento por usuário, com número de revisão para não sobrescrever outro aparelho.
import type { Identity } from './auth'

export type Query = (text: string, params?: unknown[]) => Promise<Record<string, unknown>[]>

export interface Deps {
  verify(token: string): Promise<Identity>
  query: Query
  /** e-mails liberados separados por vírgula, ou * para qualquer conta */
  allowed: string
}

const MAX_BYTES = 1_500_000

export async function ensureSchema(query: Query) {
  await query(`create table if not exists app_state (
    user_id    text primary key,
    data       jsonb not null,
    revision   integer not null,
    updated_at timestamptz not null default now()
  )`)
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

export async function handle(req: Request, deps: Deps): Promise<Response> {
  if (req.method !== 'GET' && req.method !== 'PUT') return reply(405, { error: 'metodo' })

  const who = await authorize(req, deps)
  if (who instanceof Response) return who

  if (req.method === 'GET') {
    const [row] = await deps.query('select data, revision from app_state where user_id = $1', [who.uid])
    return reply(200, row ? { revision: Number(row.revision), data: row.data } : { revision: 0, data: null })
  }

  const text = await req.text()
  if (new TextEncoder().encode(text).length > MAX_BYTES) return reply(413, { error: 'grande-demais' })
  let body: { revision?: unknown; data?: { version?: unknown; tasks?: unknown; completions?: unknown } }
  try {
    body = JSON.parse(text)
  } catch {
    return reply(400, { error: 'json' })
  }
  const { revision, data } = body ?? {}
  if (!Number.isInteger(revision) || (revision as number) < 0 || data?.version !== 1 || !Array.isArray(data.tasks) || !Array.isArray(data.completions))
    return reply(400, { error: 'formato' })

  const json = JSON.stringify(data)
  const [row] =
    revision === 0
      ? await deps.query(
          'insert into app_state (user_id, data, revision) values ($1, $2::jsonb, 1) on conflict (user_id) do nothing returning revision',
          [who.uid, json],
        )
      : await deps.query(
          'update app_state set data = $2::jsonb, revision = revision + 1, updated_at = now() where user_id = $1 and revision = $3 returning revision',
          [who.uid, json, revision],
        )
  return row ? reply(200, { revision: Number(row.revision) }) : reply(409, { error: 'conflito' })
}
