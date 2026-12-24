// Importação da fatura do cartão: parcelas, conciliação e baixa do pagamento.
import { diffDays } from './dates'
import { addMonths, commitments, dayIn, firstInvoiceMonth, invoiceItems, startMonth, type Commitment } from './finance'
import { categorize, descriptionKey } from './ledger'
import type { StatementRow } from './statement'
import type { AppData, Card, CardPurchase } from './types'

const cents = (v: number) => Math.round(v * 100)

/** "Loja - Parcela 3/10" ou "LOJA 03/10" */
export function installment(description: string) {
  const match =
    description.match(/\s*[-(]?\s*parc(?:ela)?\.?\s*(\d{1,2})\s*(?:\/|de)\s*(\d{1,2})\)?/i) ?? description.match(/\s+[-(]?\s*(\d{1,2})\/(\d{1,2})\)?\s*$/)
  const part = Number(match?.[1])
  const of = Number(match?.[2])
  if (!match || part < 1 || of < 2 || of > 48 || part > of) return { name: description, part: 1, of: 1 }
  return { name: (description.slice(0, match.index) + description.slice(match.index! + match[0].length)).trim() || description, part, of }
}

/**
 * Compra fica negativa, estorno positivo. Cada banco usa um sinal, então vale o da maioria;
 * o pagamento da fatura anterior sai, porque ele já aparece no extrato da conta.
 */
export function invoiceRows(rows: StatementRow[], purchaseSign?: 1 | -1): StatementRow[] {
  // no PDF o sinal é conhecido (compra positiva); nos arquivos do banco vale a maioria
  const flip = (purchaseSign ?? (rows.filter((r) => r.amount > 0).length > rows.length / 2 ? 1 : -1)) === 1 ? -1 : 1
  return rows
    .map((r) => ({ ...r, amount: r.amount * flip }))
    .filter((r) => !(r.amount > 0 && /pagamento|pagto|pgto/i.test(r.description)) && !/^total\b|fatura anterior/i.test(r.description))
}

/** mês da fatura que o arquivo provavelmente representa */
export function guessInvoiceMonth(card: Card, rows: StatementRow[], today: string): string {
  const latest = rows.reduce((max, r) => (r.date > max ? r.date : max), '')
  return firstInvoiceMonth(card, latest || today)
}

export interface InvoiceItem {
  row: StatementRow
  name: string
  part: number
  of: number
  importId: string
  category: string
  status: 'novo' | 'ja-lancado' | 'repetido'
  matchId?: string
  /** assinatura cobrada nesta fatura */
  settles?: Commitment
}

function hash(text: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193)
  return (h >>> 0).toString(36)
}

export function planInvoice(data: AppData, card: Card, rows: StatementRow[], month: string): InvoiceItem[] {
  const mine = data.cardPurchases.filter((p) => p.cardId === card.id)
  const imported = new Set(mine.map((p) => p.importId))
  const history = [...data.transactions, ...data.cardPurchases]
  const seen = new Map<string, number>()
  const used = new Set<string>()
  const settled = new Set<string>()

  return rows.map((row): InvoiceItem => {
    const { name, part, of } = installment(row.description)
    const base = hash(`${row.bankId ?? descriptionKey(name)}|${row.date}|${cents(row.amount)}|${part}/${of}`)
    const n = seen.get(base) ?? 0
    seen.set(base, n + 1)
    const importId = n ? `${base}.${n}` : base
    const item = { row, name, part, of, importId, category: categorize(name, history, row.category) }
    if (imported.has(importId)) return { ...item, status: 'repetido' }

    const value = -cents(row.amount)
    const each = (p: CardPurchase) => cents(p.amount / p.installments)
    if (of > 1) {
      // a parcela de uma compra que já está lançada, por outra fatura ou à mão
      // o banco pode pôr na primeira parcela os centavos que sobram da divisão (até um por parcela)
      const off = (p: CardPurchase) => Math.abs(each(p) - value)
      const [known] = mine
        .filter((p) => {
          const offset = p.offset ?? 0
          const index = part - 1 - offset
          if (used.has(p.id) || offset + p.installments !== of || index < 0 || off(p) > (p.importId ? Math.max(5, of) : 5)) return false
          const distance = addMonths(startMonth(card, p), index)
          const near = distance >= addMonths(month, -1) && distance <= addMonths(month, 1)
          return near && (!p.importId || descriptionKey(p.description) === descriptionKey(name))
        })
        .sort((a, b) => off(a) - off(b))
      if (known) {
        used.add(known.id)
        // lançada à mão ganha a marca do banco; vinda de outra fatura já está prevista
        return { ...item, category: known.category, status: known.importId ? 'repetido' : 'ja-lancado', matchId: known.id }
      }
    } else {
      const match = mine.find((p) => !p.importId && !used.has(p.id) && p.installments === 1 && cents(p.amount) === value && Math.abs(diffDays(p.date, row.date)) <= 3)
      if (match) {
        used.add(match.id)
        return { ...item, category: match.category, status: 'ja-lancado', matchId: match.id }
      }
    }

    const settles = [addMonths(month, -1), month]
      .flatMap((m) => commitments(data, m))
      .find((c) => c.kind === 'assinatura' && !c.paid && !settled.has(c.key) && cents(c.amount) === value && Math.abs(diffDays(c.due, row.date)) <= 5)
    if (settles) settled.add(settles.key)
    return { ...item, category: settles?.category ?? item.category, status: 'novo', settles }
  })
}

export function applyInvoice(data: AppData, card: Card, month: string, items: InvoiceItem[], makeId: () => string): AppData {
  const matched = new Map(items.filter((i) => i.status === 'ja-lancado').map((i) => [i.matchId, i]))
  const payments = [...data.payments]
  const added: CardPurchase[] = []
  for (const item of items.filter((i) => i.status === 'novo')) {
    const id = makeId()
    // da parcela atual em diante; as anteriores já passaram
    const remaining = item.of - item.part + 1
    added.push({
      id, cardId: card.id, date: item.row.date, amount: (-cents(item.row.amount) * remaining) / 100, installments: remaining,
      description: item.name, category: item.category, invoice: month, offset: item.part - 1 || undefined, importId: item.importId,
    })
    if (item.settles && !payments.some((p) => p.key === item.settles!.key)) payments.push({ key: item.settles.key, txId: id })
  }
  const cardPurchases = [
    ...data.cardPurchases.map((p) => {
      const item = matched.get(p.id)
      return item ? { ...p, importId: item.importId, invoice: addMonths(month, -(item.part - 1 - (p.offset ?? 0))) } : p
    }),
    ...added,
  ]
  return settleInvoice({ ...data, cardPurchases, payments }, card, month)
}

/** se o extrato da conta já mostra o pagamento exato desta fatura, dá baixa nela */
function settleInvoice(data: AppData, card: Card, month: string): AppData {
  const key = `fatura:${card.id}:${month}`
  const total = invoiceItems(card, data.cardPurchases, month).reduce((s, x) => s + cents(x.value), 0)
  if (total <= 0 || data.payments.some((p) => p.key === key)) return data
  const linked = new Set(data.payments.map((p) => p.txId))
  const due = dayIn(month, card.dueDay)
  const tx = data.transactions.find((t) => !linked.has(t.id) && cents(t.amount) === -total && Math.abs(diffDays(due, t.date)) <= 7)
  return tx ? { ...data, payments: [...data.payments, { key, txId: tx.id }] } : data
}
