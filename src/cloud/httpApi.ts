// Fala com /api/state: monta os dados a partir do documento e das linhas, e envia só o que mudou.
import type { AppData } from '../domain/types'
import { COLLECTIONS, PROTOCOL, rowId, rowsOf, withoutRows, type Changes, type Collection, type Row } from './rows'
import { ApiError, stable, type Api, type Remote } from './sync'

/** o que o servidor tinha numa revisão: um resumo por linha, para descobrir o que mudou */
export interface Baseline {
  uid: string
  revision: number
  rows: Record<Collection, Record<string, string>>
}

export interface BaselineStore {
  load(): Baseline | null
  save(baseline: Baseline): void
}

/** divide envios grandes, como restaurar um backup ou apagar tudo */
const CHUNK_CHARS = 1_500_000

function summary(row: Row): string {
  const text = stable(row)
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193)
  return `${text.length}:${(h >>> 0).toString(36)}`
}

const summaries = (rows: (c: Collection) => Row[]) =>
  Object.fromEntries(COLLECTIONS.map((c) => [c, Object.fromEntries(rows(c).map((row) => [rowId(c, row), summary(row)]))])) as Baseline['rows']

interface Item {
  collection: Collection
  id: string
  row?: Row
}

function differences(baseline: Baseline, data: AppData): Item[] {
  return COLLECTIONS.flatMap((collection) => {
    const before = baseline.rows[collection] ?? {}
    const now = new Map(rowsOf(data, collection).map((row) => [rowId(collection, row), row]))
    return [
      ...[...now].filter(([id, row]) => before[id] !== summary(row)).map(([id, row]) => ({ collection, id, row })),
      ...Object.keys(before).filter((id) => !now.has(id)).map((id) => ({ collection, id })),
    ]
  })
}

function chunks(items: Item[]): Item[][] {
  const out: Item[][] = [[]]
  let size = 0
  for (const item of items) {
    const length = item.row ? JSON.stringify(item.row).length : item.id.length
    if (size + length > CHUNK_CHARS && out[out.length - 1]!.length) {
      out.push([])
      size = 0
    }
    out[out.length - 1]!.push(item)
    size += length
  }
  return out
}

function toChanges(items: Item[]): Changes {
  const changes: Changes = {}
  for (const { collection, id, row } of items) {
    const change = (changes[collection] ??= { upsert: [], remove: [] })
    row ? change.upsert.push(row) : change.remove.push(id)
  }
  return changes
}

const MESSAGES: Record<number, string> = {
  401: 'Sua sessão expirou. Saia e entre de novo.',
  403: 'Este e-mail não está liberado para usar a nuvem.',
  413: 'Os dados ficaram grandes demais para enviar.',
  426: 'Há uma versão nova do app. Recarregue a página.',
  503: 'A nuvem ainda não foi configurada no servidor.',
}

export function httpApi(uid: string, token: () => Promise<string>, store: BaselineStore, send: typeof fetch = (...a) => fetch(...a), base = '/api/state'): Api {
  let memory: Baseline | null = null
  const keep = (baseline: Baseline) => {
    memory = baseline
    store.save(baseline)
  }
  const known = (revision: number) => [memory, store.load()].find((b) => b?.uid === uid && b.revision === revision) ?? null

  const call = async (query: string, init?: RequestInit) => {
    const res = await send(base + query, { ...init, headers: { Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json' } })
    if (res.ok || res.status === 409) return res
    throw new ApiError(MESSAGES[res.status] ?? `O servidor respondeu com erro (${res.status}).`)
  }
  const read = async <T>(query: string) => (await (await call(`?v=${PROTOCOL}${query}`)).json()) as T

  /** todas as linhas de uma lista, ou null se a revisão mudou no meio das páginas */
  const all = async (collection: Collection, revision: number) => {
    const rows: Row[] = []
    for (let after: number | null = 0; after !== null; ) {
      const page: { revision: number; rows: Row[]; next: number | null } = await read(`&rows=${collection}&after=${after}`)
      if (page.revision !== revision) return null
      rows.push(...page.rows)
      after = page.next
    }
    return rows
  }

  const get = async (): Promise<Remote> => {
    for (let attempt = 0; attempt < 3; attempt++) {
      const head = await read<Remote>('')
      if (!head.data) return head
      const lists = await Promise.all(COLLECTIONS.map((c) => all(c, head.revision)))
      if (lists.some((rows) => !rows)) continue
      const rows = Object.fromEntries(COLLECTIONS.map((c, i) => [c, lists[i]!]))
      keep({ uid, revision: head.revision, rows: summaries((c) => rows[c]!) })
      return { revision: head.revision, data: { ...head.data, ...rows } as AppData }
    }
    throw new ApiError('Os dados estão mudando em outro aparelho. Tente de novo em instantes.')
  }

  return {
    head: async () => (await read<Remote>('')).revision,
    get,
    put: async (revision, data) => {
      let baseline = known(revision)
      if (!baseline && revision === 0) baseline = { uid, revision, rows: summaries(() => []) }
      if (!baseline) {
        await get()
        baseline = known(revision)
        if (!baseline) return 'conflict'
      }
      const doc = withoutRows(data)
      let current = baseline
      for (const chunk of chunks(differences(baseline, data))) {
        const changes = toChanges(chunk)
        const res = await call('', { method: 'PUT', body: JSON.stringify({ protocol: PROTOCOL, revision: current.revision, data: doc, changes }) })
        if (res.status === 409) return 'conflict'
        // uma cópia por parte, não por linha
        const rows = Object.fromEntries(COLLECTIONS.map((c) => [c, { ...current.rows[c] }])) as Baseline['rows']
        for (const { collection, id, row } of chunk) {
          if (row) rows[collection][id] = summary(row)
          else delete rows[collection][id]
        }
        current = { uid, revision: ((await res.json()) as { revision: number }).revision, rows }
        keep(current)
      }
      return { revision: current.revision }
    },
  }
}
