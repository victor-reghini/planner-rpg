/// <reference types="node" />
import { firebaseVerifier } from '../../server/auth'
import { handleCalendar, type CalendarDeps } from '../../server/calendar'
import { reply } from '../../server/state'

let deps: CalendarDeps | null = null

export default async (req: Request) => {
  const projectId = process.env.VITE_FIREBASE_PROJECT_ID
  const allowed = process.env.ALLOWED_EMAILS
  if (!projectId || !allowed) return reply(503, { error: 'nao-configurado' })
  deps ??= { allowed, verify: firebaseVerifier(projectId), fetch }
  return handleCalendar(req, deps)
}

export const config = { path: '/api/calendar' }
