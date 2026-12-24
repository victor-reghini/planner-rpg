// Contas bancárias: categorias, conciliação do extrato, saldos e relatório.
import { diffDays } from './dates'
import { addMonths, commitments, spendingByCategory, TRANSFER, type Commitment } from './finance'
import type { Statement, StatementRow } from './statement'
import type { Account, AppData, Transaction } from './types'

const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
/** a mesma loja em dias diferentes: sem números nem pontuação */
export const descriptionKey = (s: string) => plain(s).replace(/[^a-z]+/g, ' ').trim()
const cents = (v: number) => Math.round(v * 100)

const RULES: [RegExp, string][] = [
  [/pagamento (de |da )?fatura|pagto cartao (de )?credito/, 'cartão'],
  [/\biof\b|\bjuros\b|\bencargos\b|\brotativo\b|\bmulta\b|\btarifa|anuidade/, 'taxas'],
  [/\b(aplicacao|resgate|rdb|caixinha)\b|invest ?facil|rende ?facil|transferencia entre contas/, TRANSFER],
  [/emprestimo|\bcdc\b/, 'empréstimo'],
  [/salario/, 'salário'],
  [/supermercado|\bmercado\b(?! ?(livre|pago))|atacad|hortifruti|acougue|padaria/, 'mercado'],
  [/ifood|rappi|restaurante|lanchonete|pizzaria|hamburg|burger|mc ?donald/, 'alimentação'],
  [/\buber\b|99 ?(app|pop|tecnologia)|\bposto\b|combustivel|estacionamento|pedagio|\bmetro\b|onibus/, 'transporte'],
  [/farmacia|drogaria|drogasil|droga raia|clinica|laboratorio|hospital|unimed/, 'saúde'],
  [/aluguel|condominio|energia|\benel\b|cemig|copel|sabesp|saneamento|\bagua\b/, 'moradia'],
  [/internet|\bvivo\b|\bclaro\b|\btim\b/, 'internet e telefone'],
  [/netflix|spotify|prime video|amazon prime|disney|youtube|assinatura/, 'assinaturas'],
  [/academia|smart ?fit/, 'academia'],
  [/cinema|ingresso|steam|playstation/, 'lazer'],
  [/faculdade|curso|escola|udemy|alura|livraria/, 'estudos'],
]

/** o que você já escolheu para a mesma descrição vale mais que as regras, e elas mais que a categoria do banco */
export function categorize(description: string, history: { description: string; category: string }[], bank = 'outros'): string {
  const key = descriptionKey(description)
  const known = key ? [...history].reverse().find((t) => t.category !== 'outros' && descriptionKey(t.description) === key) : undefined
  if (known) return known.category
  const text = plain(description)
  return RULES.find(([pattern]) => pattern.test(text))?.[1] ?? bank
}

// ---------- importação ----------

export interface ImportItem {
  row: StatementRow
  importId: string
  category: string
  status: 'novo' | 'ja-lancado' | 'repetido'
  /** lançamento feito à mão que corresponde a esta linha */
  matchId?: string
  /** conta a pagar que esta saída quita */
  settles?: Commitment
}

/** FNV-1a: identificador curto, para o documento não crescer à toa */
function hash(text: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193)
  return (h >>> 0).toString(36)
}

export function planImport(data: AppData, accountId: string, rows: StatementRow[]): ImportItem[] {
  const imported = new Set(data.transactions.filter((t) => t.accountId === accountId).map((t) => t.importId))
  const seen = new Map<string, number>()
  const used = new Set<string>()
  const settled = new Set<string>()

  return rows.map((row): ImportItem => {
    const base = hash(`${row.bankId ?? descriptionKey(row.description)}|${row.date}|${cents(row.amount)}`)
    const n = seen.get(base) ?? 0
    seen.set(base, n + 1)
    const importId = n ? `${base}.${n}` : base
    const item = { row, importId, category: categorize(row.description, [...data.cardPurchases, ...data.transactions], row.category) }
    if (imported.has(importId)) return { ...item, status: 'repetido' }

    const distance = (t: Transaction) => Math.abs(diffDays(t.date, row.date))
    const match = data.transactions
      .filter((t) => !t.importId && !used.has(t.id) && (!t.accountId || t.accountId === accountId) && cents(t.amount) === cents(row.amount) && distance(t) <= 3)
      .sort((a, b) => distance(a) - distance(b))[0]
    if (match) {
      used.add(match.id)
      return { ...item, category: match.category, status: 'ja-lancado', matchId: match.id }
    }

    const month = row.date.slice(0, 7)
    const settles =
      row.amount < 0
        ? [addMonths(month, -1), month, addMonths(month, 1)]
            .flatMap((m) => commitments(data, m))
            .find((c) => !c.paid && !settled.has(c.key) && cents(c.amount) === -cents(row.amount) && Math.abs(diffDays(c.due, row.date)) <= 5)
        : undefined
    if (settles) settled.add(settles.key)
    return { ...item, category: settles?.category ?? item.category, status: 'novo', settles }
  })
}

export function applyImport(data: AppData, accountId: string, items: ImportItem[], balance: Statement['balance'], makeId: () => string): AppData {
  const matched = new Map(items.filter((i) => i.status === 'ja-lancado').map((i) => [i.matchId, i]))
  const added: Transaction[] = []
  const payments = [...data.payments]
  for (const item of items.filter((i) => i.status === 'novo')) {
    const id = makeId()
    added.push({ id, date: item.row.date, amount: item.row.amount, category: item.category, description: item.row.description, accountId, importId: item.importId })
    if (item.settles && !payments.some((p) => p.key === item.settles!.key)) payments.push({ key: item.settles.key, txId: id })
  }
  const transactions = [
    // o que já estava lançado ganha a data do banco e passa a pertencer à conta
    ...data.transactions.map((t) => {
      const item = matched.get(t.id)
      return item ? { ...t, date: item.row.date, accountId, importId: item.importId } : t
    }),
    ...added,
  ]
  const next = { ...data, transactions, payments }
  const anchor = data.accounts.find((a) => a.id === accountId)?.anchor
  return balance && (!anchor || balance.date >= anchor.date) ? setBalance(next, accountId, balance.value, balance.date) : next
}

// ---------- saldos ----------

/** guarda o saldo de um dia e quais lançamentos dele já estavam contados */
export function setBalance(data: AppData, accountId: string, balance: number, date: string): AppData {
  const counted = data.transactions.filter((t) => t.accountId === accountId && t.date === date).map((t) => t.id)
  return { ...data, accounts: data.accounts.map((a) => (a.id === accountId ? { ...a, anchor: { balance, date, counted } } : a)) }
}

export function accountBalance(data: AppData, account: Account): number | null {
  const { anchor } = account
  if (!anchor) return null
  const counted = new Set(anchor.counted)
  const after = data.transactions.filter((t) => t.accountId === account.id && (t.date > anchor.date || (t.date === anchor.date && !counted.has(t.id))))
  return (cents(anchor.balance) + after.reduce((s, t) => s + cents(t.amount), 0)) / 100
}

// ---------- relatório ----------

function totals(data: AppData, month: string) {
  const tx = data.transactions.filter((t) => t.date.startsWith(month) && t.category !== TRANSFER)
  return {
    received: tx.reduce((s, t) => s + Math.max(0, cents(t.amount)), 0) / 100,
    spent: tx.reduce((s, t) => s + Math.max(0, -cents(t.amount)), 0) / 100,
    byCategory: spendingByCategory(data, month),
  }
}

export function monthReport(data: AppData, month: string) {
  const now = totals(data, month)
  const before = totals(data, addMonths(month, -1))
  const categories = [...now.byCategory]
    .sort((a, b) => b[1] - a[1])
    .map(([name, value]) => ({
      name,
      value: value / 100,
      share: now.spent ? value / 100 / now.spent : 0,
      previous: (before.byCategory.get(name) ?? 0) / 100,
    }))
  return { received: now.received, spent: now.spent, net: (cents(now.received) - cents(now.spent)) / 100, previousSpent: before.spent, categories }
}

export const cashflow = (data: AppData, month: string, months = 6) =>
  Array.from({ length: months }, (_, i) => {
    const m = addMonths(month, i - months + 1)
    const { received, spent } = totals(data, m)
    return { month: m, received, spent }
  })
