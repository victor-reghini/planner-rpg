import { PGlite } from '@electric-sql/pglite'
import { exportJWK, generateKeyPair, createLocalJWKSet, SignJWT } from 'jose'
import { beforeEach, describe, expect, it } from 'vitest'
import { emptyData } from '../src/domain/seed'
import { firebaseVerifier } from './auth'
import { ensureSchema, handle, type Deps } from './state'

let deps: Deps

beforeEach(async () => {
  const db = new PGlite()
  const query: Deps['query'] = async (text, params) => (await db.query<Record<string, unknown>>(text, params)).rows
  await ensureSchema(query)
  deps = {
    query,
    allowed: 'ana@exemplo.com, bia@exemplo.com',
    // o "token" do teste é o próprio nome de usuário
    verify: async (token) => ({ uid: token, email: `${token.replace('-sem-verificar', '')}@exemplo.com`, emailVerified: !token.endsWith('-sem-verificar') }),
  }
})

const call = (user: string | null, body?: unknown, allowed = deps.allowed) =>
  handle(
    new Request('http://x/api/state?v=2', {
      method: body === undefined ? 'GET' : 'PUT',
      headers: user ? { Authorization: `Bearer ${user}` } : {},
      body: body === undefined ? undefined : JSON.stringify({ protocol: 2, ...(body as object) }),
    }),
    { ...deps, allowed },
  )

describe('API do planner', () => {
  it('guarda por usuário e recusa revisão antiga', async () => {
    expect(await (await call('ana')).json()).toEqual({ revision: 0, data: null })
    expect(await (await call('ana', { revision: 0, data: emptyData() })).json()).toEqual({ revision: 1 })
    expect((await call('ana', { revision: 0, data: emptyData() })).status).toBe(409)
    expect(await (await call('ana', { revision: 1, data: { ...emptyData(), isDemo: true } })).json()).toEqual({ revision: 2 })
    expect((await call('ana', { revision: 1, data: emptyData() })).status).toBe(409)
    expect((await (await call('ana')).json()).data.isDemo).toBe(true)
    expect((await (await call('bia')).json()).data).toBeNull()
  })

  it('exige login, e-mail liberado e verificado', async () => {
    expect((await call(null)).status).toBe(401)
    expect((await call('caio')).status).toBe(403)
    expect((await call('ana-sem-verificar')).status).toBe(403)
    expect((await call('caio', undefined, '*')).status).toBe(200)
    expect((await call('ana', undefined, '')).status).toBe(403)
  })

  it('recusa corpo que não é um planner', async () => {
    expect((await call('ana', { revision: 0, data: { version: 1 } })).status).toBe(400)
    expect((await call('ana', { revision: -1, data: emptyData() })).status).toBe(400)
    expect((await call('ana', { revision: 0, data: { ...emptyData(), tasks: ['x'.repeat(1_600_000)] } })).status).toBe(413)
  })
})

describe('token do Firebase', async () => {
  const { publicKey, privateKey } = await generateKeyPair('RS256')
  const keys = createLocalJWKSet({ keys: [{ ...(await exportJWK(publicKey)), kid: 'k', alg: 'RS256' }] })
  const verify = firebaseVerifier('meu-projeto', keys)
  const sign = (aud: string, expires = '1h') =>
    new SignJWT({ email: 'ana@exemplo.com', email_verified: true })
      .setProtectedHeader({ alg: 'RS256', kid: 'k' })
      .setIssuer(`https://securetoken.google.com/${aud}`)
      .setAudience(aud)
      .setSubject('uid-1')
      .setIssuedAt()
      .setExpirationTime(expires)
      .sign(privateKey)

  it('aceita só o token deste projeto e dentro do prazo', async () => {
    expect(await verify(await sign('meu-projeto'))).toEqual({ uid: 'uid-1', email: 'ana@exemplo.com', emailVerified: true })
    await expect(verify(await sign('outro-projeto'))).rejects.toThrow()
    await expect(verify(await sign('meu-projeto', '-1m'))).rejects.toThrow()
  })
})
