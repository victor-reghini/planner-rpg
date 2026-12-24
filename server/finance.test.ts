import { PGlite } from '@electric-sql/pglite'
import { beforeEach, describe, expect, it } from 'vitest'
import { httpApi, type Baseline } from '../src/cloud/httpApi'
import { createSync, stable, type Meta, type Status } from '../src/cloud/sync'
import { demoData, emptyData } from '../src/domain/seed'
import type { AppData, Transaction } from '../src/domain/types'
import { ensureSchema, handle, type Deps, type Query } from './state'

let query: Query
let deps: Deps
/** corpo de cada envio do app, para conferir que só vai o que mudou */
let sent: { changes: Record<string, { upsert: unknown[]; remove: string[] }> }[]

beforeEach(async () => {
  const db = new PGlite()
  query = async (text, params) => (await db.query<Record<string, unknown>>(text, params)).rows
  await ensureSchema(query)
  deps = { query, allowed: '*', verify: async (uid) => ({ uid, emailVerified: true }) }
  sent = []
})

const send = (async (url: string, init?: RequestInit) => {
  if (init?.method === 'PUT') sent.push(JSON.parse(String(init.body)))
  return handle(new Request(`http://x${url}`, init), deps)
}) as typeof fetch

function device(data: AppData, uid = 'ana') {
  let baseline: Baseline | null = null
  const d = { data, meta: null as Meta | null, status: '' as Status | '' }
  const api = httpApi(uid, async () => uid, { load: () => baseline, save: (b) => void (baseline = b) }, send)
  const sync = createSync(uid, api, { data: () => d.data, apply: (x) => void (d.data = x), meta: () => d.meta, setMeta: (m) => void (d.meta = m) }, (s) => void (d.status = s))
  return Object.assign(d, { sync, api })
}

const tx = (id: string, extra: Partial<Transaction> = {}): Transaction => ({ id, date: '2026-03-04', amount: -10.5, category: 'mercado', description: 'Feira', ...extra })
const full = (): AppData => ({
  ...emptyData(),
  accounts: [{ id: 'a', name: 'Banco', anchor: { balance: 100.25, date: '2026-03-01', counted: ['t1'] } }],
  cards: [{ id: 'c', name: 'Cartão', limit: 5000, closingDay: 3, dueDay: 10 }],
  transactions: [tx('t1', { accountId: 'a', importId: 'x1' }), tx('t2', { amount: 0.1 + 0.2 })],
  cardPurchases: [{ id: 'p', cardId: 'c', date: '2026-02-01', amount: 99.9, installments: 3, description: 'Loja', category: 'outros', invoice: '2026-03', offset: 1, importId: 'x2' }],
  payments: [{ key: 'fatura:c:2026-03', txId: 't2' }],
})
const count = async (table: string) => Number((await query(`select count(*) as n from ${table}`))[0]!.n)

describe('finanças em tabelas', () => {
  it('leva todos os campos a outro aparelho e não os deixa no documento', async () => {
    const phone = device(full())
    await phone.sync.sync(true)
    const laptop = device(emptyData())
    await laptop.sync.sync(true)
    for (const key of ['accounts', 'cards', 'transactions', 'cardPurchases', 'payments'] as const) expect(stable(laptop.data[key])).toBe(stable(full()[key]))
    const [row] = await query('select data from app_state')
    expect(Object.keys(row!.data as object)).not.toContain('transactions')
    expect([await count('fin_transactions'), await count('fin_card_purchases'), await count('fin_payments')]).toEqual([2, 1, 1])
    expect(laptop.sync.pending()).toBe(false)
  })

  it('envia só o que mudou, inclusive o que foi apagado, e mantém a marca do lote', async () => {
    const phone = device(full())
    await phone.sync.sync(true)
    await query("update fin_transactions set batch = 'carga-1'")
    phone.data = { ...phone.data, transactions: [{ ...phone.data.transactions[0]!, category: 'lazer' }, tx('t3')] }
    await phone.sync.sync(false)
    const changes = sent.at(-1)!.changes.transactions!
    expect([changes.upsert.length, changes.remove, Object.keys(sent.at(-1)!.changes)]).toEqual([2, ['t2'], ['transactions']])
    expect(await query('select id, category, batch from fin_transactions order by id')).toEqual([
      { id: 't1', category: 'lazer', batch: 'carga-1' },
      { id: 't3', category: 'mercado', batch: null },
    ])
  })

  it('não grava nada quando a revisão é antiga', async () => {
    const phone = device(full())
    await phone.sync.sync(true)
    const laptop = device(emptyData())
    await laptop.sync.sync(true)
    phone.data = { ...phone.data, transactions: [...phone.data.transactions, tx('do-celular')] }
    await phone.sync.sync(false)
    laptop.data = { ...laptop.data, transactions: [tx('do-notebook')] }
    await laptop.sync.sync(false)
    expect(laptop.status).toBe('conflito')
    expect((await query('select id from fin_transactions order by id')).map((r) => r.id)).toEqual(['do-celular', 't1', 't2'])
  })

  it('não apaga a conta quando o aparelho volta só com os dados de exemplo', async () => {
    const phone = device(full())
    await phone.sync.sync(true)
    phone.data = demoData('2026-03-04') // cópia local perdida, marca de sincronização mantida
    await phone.sync.sync(true)
    expect([phone.data.isDemo, phone.data.transactions.length, await count('fin_transactions')]).toEqual([false, 2, 2])
    phone.data = demoData('2026-03-04')
    await phone.sync.sync(false)
    expect([phone.data.transactions.length, await count('fin_transactions')]).toEqual([2, 2])
  })

  it('carrega um histórico grande em partes e o apaga', async () => {
    const many = Array.from({ length: 13_000 }, (_, i) => tx(`t${i}`, { description: `Compra número ${i} com um nome comprido o bastante para pesar` }))
    const phone = device({ ...emptyData(), transactions: many })
    await phone.sync.sync(true)
    expect([phone.status, sent.length > 1, await count('fin_transactions')]).toEqual(['salvo', true, 13_000])
    const laptop = device(emptyData())
    await laptop.sync.sync(true)
    expect([laptop.data.transactions.length, laptop.data.transactions.at(-1)!.id]).toEqual([13_000, 't12999'])
    laptop.data = emptyData()
    await laptop.sync.sync(false)
    expect([laptop.status, await count('fin_transactions')]).toEqual(['salvo', 0])
  }, 30_000)

  it('passa o documento antigo para as tabelas, sem mudar a revisão e guardando o original', async () => {
    const old = full()
    await query('insert into app_state (user_id, data, revision) values ($1, $2::jsonb, 7)', ['ana', JSON.stringify(old)])
    const phone = device(old)
    phone.meta = { uid: 'ana', revision: 7, hash: (await import('../src/cloud/sync')).hash(old) }
    await phone.sync.sync(true)
    expect([phone.status, phone.meta.revision, await count('fin_transactions'), await count('app_state_backup')]).toEqual(['salvo', 7, 2, 1])
    const laptop = device(emptyData())
    await laptop.sync.sync(true)
    expect(stable(laptop.data.cardPurchases)).toBe(stable(old.cardPurchases))
    expect(await count('app_state_backup')).toBe(1)
  })

  it('separa os usuários', async () => {
    await device(full(), 'ana').sync.sync(true)
    const bia = device(emptyData(), 'bia')
    await bia.sync.sync(true)
    bia.data = { ...bia.data, transactions: [tx('t1', { description: 'da Bia' })] }
    await bia.sync.sync(false)
    expect((await query('select user_id, description from fin_transactions where id = $1 order by user_id', ['t1'])).map((r) => r.description)).toEqual(['Feira', 'da Bia'])
  })

  it('recusa um app antigo, que apagaria as finanças, e linhas mal formadas', async () => {
    const auth = { Authorization: 'Bearer ana' }
    expect((await handle(new Request('http://x/api/state', { headers: auth }), deps)).status).toBe(426)
    const put = (body: object) => handle(new Request('http://x/api/state', { method: 'PUT', headers: auth, body: JSON.stringify(body) }), deps)
    expect((await put({ revision: 0, data: emptyData() })).status).toBe(426)
    const bad = { transactions: { upsert: [{ id: 't', amount: 'dez' }], remove: [] } }
    expect((await put({ protocol: 2, revision: 0, data: emptyData(), changes: bad })).status).toBe(400)
    expect(await count('app_state')).toBe(0)
  })
})
