// Finanças em tabelas: uma linha por conta, cartão, lançamento, compra e pagamento, sempre por usuário.
// As colunas `batch` e `updated_at` são só do banco: o app não as envia nem as apaga.
import { COLLECTIONS, rowId, ROW_KEYS, type Changes, type Collection, type Row } from '../src/cloud/rows'
import type { Account, Card, CardPurchase, Payment, Transaction } from '../src/domain/types'
import type { Query } from './state'

type Kind = 'text' | 'numeric' | 'integer' | 'jsonb'
/** um campo novo no tipo do app não compila enquanto não ganhar coluna */
type Columns<T, Key extends keyof T> = Record<Exclude<keyof T, Key>, readonly [column: string, kind: Kind]>

const account: Columns<Account, 'id'> = { name: ['name', 'text'], anchor: ['anchor', 'jsonb'] }
const card: Columns<Card, 'id'> = { name: ['name', 'text'], limit: ['credit_limit', 'numeric'], closingDay: ['closing_day', 'integer'], dueDay: ['due_day', 'integer'] }
const transaction: Columns<Transaction, 'id'> = {
  date: ['date', 'text'], amount: ['amount', 'numeric'], category: ['category', 'text'], description: ['description', 'text'],
  accountId: ['account_id', 'text'], importId: ['import_id', 'text'],
}
const purchase: Columns<CardPurchase, 'id'> = {
  cardId: ['card_id', 'text'], date: ['date', 'text'], amount: ['amount', 'numeric'], installments: ['installments', 'integer'],
  description: ['description', 'text'], category: ['category', 'text'], invoice: ['invoice', 'text'], offset: ['parts_before', 'integer'],
  importId: ['import_id', 'text'],
}
const payment: Columns<Payment, 'key'> = { txId: ['tx_id', 'text'] }

const TABLES: Record<Collection, { table: string; columns: Record<string, readonly [string, Kind]> }> = {
  accounts: { table: 'fin_accounts', columns: account },
  cards: { table: 'fin_cards', columns: card },
  transactions: { table: 'fin_transactions', columns: transaction },
  cardPurchases: { table: 'fin_card_purchases', columns: purchase },
  /** a coluna id guarda a chave do compromisso pago */
  payments: { table: 'fin_payments', columns: payment },
}

export async function ensureFinanceSchema(query: Query) {
  for (const { table, columns } of Object.values(TABLES)) {
    await query(`create table if not exists ${table} (
      user_id text not null,
      id      text not null,
      ${Object.values(columns).map(([column, kind]) => `${column} ${kind}`).join(', ')},
      seq        bigint generated always as identity,
      batch      text,
      updated_at timestamptz not null default now(),
      primary key (user_id, id)
    )`)
    await query(`create index if not exists ${table}_seq on ${table} (user_id, seq)`)
  }
}

/** confere o que chegou antes de mandar ao banco; devolve false em vez de deixar o SQL falhar */
export function validChanges(changes: unknown): changes is Changes {
  if (!changes || typeof changes !== 'object') return false
  return Object.entries(changes).every(([name, change]) => {
    if (!COLLECTIONS.includes(name as Collection)) return false
    const { columns } = TABLES[name as Collection]
    const { upsert, remove } = change as { upsert?: unknown; remove?: unknown }
    if (!Array.isArray(upsert) || !Array.isArray(remove) || !remove.every((id) => typeof id === 'string')) return false
    return upsert.every((row: Row | null) => {
      if (!row || typeof row[ROW_KEYS[name as Collection]] !== 'string') return false
      return Object.entries(columns).every(([field, [, kind]]) => {
        const value = row[field]
        if (value === undefined || value === null) return true
        if (kind === 'jsonb') return typeof value === 'object'
        if (kind === 'text') return typeof value === 'string'
        return typeof value === 'number' && (kind === 'numeric' || Number.isInteger(value))
      })
    })
  })
}

/**
 * Uma instrução só, para valer tudo ou nada: avança a revisão do documento e, se ela ainda era a
 * esperada, grava e apaga as linhas. Sem linha devolvida, houve conflito e nada mudou.
 */
export function writeStatement(uid: string, revision: number, doc: string, changes: Changes, bump = true) {
  const params: unknown[] = [uid, doc]
  const param = (value: unknown) => `$${params.push(value)}`
  const parts = [
    revision === 0
      ? `head as (insert into app_state (user_id, data, revision) values ($1, $2::jsonb, 1) on conflict (user_id) do nothing returning revision)`
      : `head as (update app_state set data = $2::jsonb, revision = revision + ${bump ? 1 : 0}, updated_at = now() where user_id = $1 and revision = ${param(revision)} returning revision)`,
  ]
  for (const collection of COLLECTIONS) {
    const change = changes[collection]
    if (!change) continue
    const { table, columns } = TABLES[collection]
    const fields = Object.entries(columns)
    if (change.upsert.length) {
      // ids repetidos derrubariam a instrução: vale o último
      const rows = [...new Map(change.upsert.map((row) => [rowId(collection, row), { ...row, id: rowId(collection, row) }])).values()]
      parts.push(`put_${table} as (
        insert into ${table} (user_id, id, ${fields.map(([, [column]]) => column).join(', ')})
        select $1, r."id", ${fields.map(([field]) => `r."${field}"`).join(', ')}
        from jsonb_to_recordset(${param(JSON.stringify(rows))}::jsonb) as r("id" text, ${fields.map(([field, [, kind]]) => `"${field}" ${kind}`).join(', ')})
        where exists (select 1 from head)
        on conflict (user_id, id) do update set ${fields.map(([, [column]]) => `${column} = excluded.${column}`).join(', ')}, updated_at = now()
      )`)
    }
    if (change.remove.length)
      parts.push(`del_${table} as (delete from ${table} where user_id = $1 and id in (select jsonb_array_elements_text(${param(JSON.stringify(change.remove))}::jsonb)) and exists (select 1 from head))`)
  }
  return { text: `with ${parts.join(',\n')}\nselect revision from head`, params }
}

/** uma página das linhas, na ordem em que foram criadas */
export async function readRows(query: Query, uid: string, collection: Collection, after: number, limit: number) {
  const { table, columns } = TABLES[collection]
  const found = await query(
    `select id, ${Object.entries(columns).map(([field, [column]]) => `${column} as "${field}"`).join(', ')}, seq from ${table} where user_id = $1 and seq > $2 order by seq limit $3`,
    [uid, after, limit],
  )
  const rows = found.map((line) => {
    const row: Row = { [ROW_KEYS[collection]]: line.id }
    for (const [field, [, kind]] of Object.entries(columns)) {
      const value = line[field]
      if (value !== null && value !== undefined) row[field] = kind === 'numeric' || kind === 'integer' ? Number(value) : value
    }
    return row
  })
  return { rows, next: found.length === limit ? Number(found[found.length - 1]!.seq) : null }
}
