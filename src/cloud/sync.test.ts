import { describe, expect, it } from 'vitest'
import { demoData, emptyData } from '../domain/seed'
import type { AppData } from '../domain/types'
import { ApiError, createSync, hash, type Api, type Meta, type Status } from './sync'

const named = (name: string): AppData => ({ ...emptyData(), settings: { ...emptyData().settings, name } })

function server() {
  const state = { revision: 0, data: null as AppData | null, down: false }
  const api: Api = {
    async head() {
      if (state.down) throw new TypeError('sem rede')
      return state.revision
    },
    async get() {
      if (state.down) throw new TypeError('sem rede')
      return structuredClone({ revision: state.revision, data: state.data })
    },
    async put(revision, data) {
      if (state.down) throw new TypeError('sem rede')
      if (revision !== state.revision) return 'conflict'
      state.data = structuredClone(data)
      return { revision: ++state.revision }
    },
  }
  return { state, api }
}

function device(api: Api, data: AppData, uid = 'u1', meta: Meta | null = null) {
  const d = { data, meta, status: '' as Status | '', message: '' }
  const sync = createSync(uid, api, { data: () => d.data, apply: (x) => void (d.data = x), meta: () => d.meta, setMeta: (m) => void (d.meta = m) }, (s, m) => {
    d.status = s
    d.message = m ?? ''
  })
  const rename = (name: string) => (d.data = { ...d.data, settings: { ...d.data.settings, name } })
  return Object.assign(d, { sync, rename })
}

describe('sincronização', () => {
  it('leva os dados do primeiro aparelho para o segundo', async () => {
    const { api, state } = server()
    const phone = device(api, named('Ana'))
    await phone.sync.sync(true)
    expect([state.revision, phone.status]).toEqual([1, 'salvo'])
    const laptop = device(api, demoData('2026-03-04'))
    await laptop.sync.sync(true)
    expect(laptop.data.settings.name).toBe('Ana')
    expect(state.revision).toBe(1)
  })

  it('nunca envia os dados de exemplo para uma conta vazia', async () => {
    const { api, state } = server()
    const phone = device(api, demoData('2026-03-04'))
    await phone.sync.sync(true)
    expect([state.data?.tasks.length, state.data?.isDemo, phone.data.isDemo]).toEqual([0, false, false])
  })

  it('envia mudanças e busca as do outro aparelho', async () => {
    const { api, state } = server()
    const phone = device(api, named('Ana'))
    await phone.sync.sync(true)
    const laptop = device(api, emptyData())
    await laptop.sync.sync(true)
    phone.rename('Ana Maria')
    await phone.sync.sync(false)
    expect(state.data?.settings.name).toBe('Ana Maria')
    await laptop.sync.sync(true)
    expect(laptop.data.settings.name).toBe('Ana Maria')
    expect(laptop.sync.pending()).toBe(false)
  })

  it('pergunta antes de descartar quando os dois mudaram', async () => {
    const { api, state } = server()
    const phone = device(api, named('Ana'))
    await phone.sync.sync(true)
    const laptop = device(api, emptyData())
    await laptop.sync.sync(true)
    phone.rename('do celular')
    laptop.rename('do notebook')
    await phone.sync.sync(false)
    await laptop.sync.sync(false)
    expect(laptop.status).toBe('conflito')
    await laptop.sync.sync(false)
    expect([state.data?.settings.name, laptop.data.settings.name]).toEqual(['do celular', 'do notebook'])
    await laptop.sync.resolve('aparelho')
    expect([state.data?.settings.name, laptop.status]).toEqual(['do notebook', 'salvo'])
    phone.rename('de novo')
    await phone.sync.sync(false)
    await phone.sync.resolve('nuvem')
    expect(phone.data.settings.name).toBe('do notebook')
  })

  it('pergunta no primeiro login se o aparelho e a conta já têm dados', async () => {
    const { api, state } = server()
    await device(api, named('nuvem')).sync.sync(true)
    const other = device(api, named('aparelho'))
    await other.sync.sync(true)
    expect([other.status, other.data.settings.name, state.data?.settings.name]).toEqual(['conflito', 'aparelho', 'nuvem'])
  })

  it('não mistura contas no mesmo aparelho sem perguntar', async () => {
    const { api, state } = server()
    const d = device(api, named('de outra conta'), 'u2', { uid: 'u1', revision: 3, hash: 'x' })
    await d.sync.sync(true)
    expect([d.status, state.revision]).toEqual(['conflito', 0])
  })

  it('guarda o que mudou sem rede e envia depois', async () => {
    const { api, state } = server()
    const phone = device(api, named('Ana'))
    await phone.sync.sync(true)
    state.down = true
    phone.rename('offline')
    await phone.sync.sync(false)
    expect([phone.status, phone.sync.pending()]).toEqual(['offline', true])
    state.down = false
    await phone.sync.sync(true)
    expect([state.data?.settings.name, phone.status]).toEqual(['offline', 'salvo'])
  })

  it('um campo novo e vazio não conta como mudança de quem já tinha os dados', () => {
    const { skippedCalendars, ...before } = named('Ana')
    expect(hash(named('Ana'))).toBe(hash(before as AppData))
    expect(hash({ ...named('Ana'), skippedCalendars: ['a'] })).not.toBe(hash(before as AppData))
    expect(skippedCalendars).toEqual([])
  })

  it('mostra o motivo quando o servidor recusa', async () => {
    const api: Api = { head: async () => 0, get: async () => Promise.reject(new ApiError('não liberado')), put: async () => ({ revision: 1 }) }
    const d = device(api, emptyData())
    await d.sync.sync(true)
    expect([d.status, d.message]).toEqual(['erro', 'não liberado'])
  })
})
