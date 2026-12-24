/// <reference types="node" />
import { neon } from '@neondatabase/serverless'
import { firebaseVerifier } from '../../server/auth'
import { ensureGoogleSchema, handleGoogle, type GoogleDeps } from '../../server/google'
import { reply } from '../../server/state'

let deps: Promise<GoogleDeps> | null = null

export default async (req: Request) => {
  const url = process.env.DATABASE_URL ?? process.env.NETLIFY_DATABASE_URL
  const projectId = process.env.VITE_FIREBASE_PROJECT_ID
  const allowed = process.env.ALLOWED_EMAILS
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim()
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim()
  if (!url || !projectId || !allowed || !clientId || !clientSecret) return reply(503, { error: 'google-nao-configurado' })
  try {
    deps ??= (async () => {
      const sql = neon(url)
      const query: GoogleDeps['query'] = (text, params) => sql.query(text, params)
      await ensureGoogleSchema(query)
      return { query, allowed, clientId, clientSecret, verify: firebaseVerifier(projectId), fetch }
    })()
    return await handleGoogle(req, await deps)
  } catch (error) {
    deps = null
    console.error(error)
    return reply(500, { error: 'servidor' })
  }
}

export const config = { path: '/api/google/*' }
