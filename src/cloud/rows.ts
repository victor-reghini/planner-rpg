// Contrato entre o app e a API: o que vira linha no banco em vez de ficar no documento do usuário.
import type { AppData } from '../domain/types'

/** versão do protocolo de /api/state; o servidor recusa app antigo, que não conhece as tabelas */
export const PROTOCOL = 2

/** listas que crescem com o tempo, e o campo que identifica cada item */
export const ROW_KEYS = { accounts: 'id', cards: 'id', transactions: 'id', cardPurchases: 'id', payments: 'key' } as const

export type Collection = keyof typeof ROW_KEYS
export const COLLECTIONS = Object.keys(ROW_KEYS) as Collection[]
export type Row = Record<string, unknown>
export type Changes = Partial<Record<Collection, { upsert: Row[]; remove: string[] }>>

export const rowsOf = (data: AppData, collection: Collection) => data[collection] as unknown as Row[]
export const rowId = (collection: Collection, row: Row) => String(row[ROW_KEYS[collection]])

/** o que sobra no documento depois de tirar as listas */
export function withoutRows(data: object): Record<string, unknown> {
  const doc: Record<string, unknown> = { ...data }
  for (const collection of COLLECTIONS) delete doc[collection]
  return doc
}
