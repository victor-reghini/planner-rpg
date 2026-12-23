/// <reference types="node" />
import { neon } from '@neondatabase/serverless'
import { firebaseVerifier } from '../../server/auth'
import { ensureSchema, handle, reply, type Deps } from '../../server/state'

let deps: Promise<Deps> | null = null

async function connect(url: string, projectId: string, allowed: string): Promise<Deps> {
  const sql = neon(url)
  const query: Deps['query'] = (text, params) => sql.query(text, params)
  await ensureSchema(query)
  return { query, allowed, verify: firebaseVerifier(projectId) }
}

export default async (req: Request) => {
  const url = process.env.DATABASE_URL ?? process.env.NETLIFY_DATABASE_URL
  const projectId = process.env.VITE_FIREBASE_PROJECT_ID
  const allowed = process.env.ALLOWED_EMAILS
  if (!url || !projectId || !allowed) return reply(503, { error: 'nao-configurado' })
  try {
    deps ??= connect(url, projectId, allowed)
    return await handle(req, await deps)
  } catch (error) {
    deps = null
    console.error(error)
    return reply(500, { error: 'servidor' })
  }
}

export const config = { path: '/api/state' }
