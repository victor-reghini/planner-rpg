import { addDays, diffDays, fromKey, toKey } from './dates'
import type { AppData, Card, CardPurchase, Debt } from './types'

/** dinheiro que só muda de lugar: não é gasto nem renda */
export const TRANSFER = 'transferência'

export const money = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

export const addMonths = (month: string, n: number): string => {
  const [y, m] = month.split('-').map(Number)
  return toKey(new Date(y!, m! - 1 + n, 1, 12)).slice(0, 7)
}

/** dia do mês, ajustado para meses mais curtos */
export const dayIn = (month: string, day: number): string => {
  const [y, m] = month.split('-').map(Number)
  const last = new Date(y!, m!, 0).getDate()
  return `${month}-${String(Math.min(day, last)).padStart(2, '0')}`
}

/** mês em que vence a primeira fatura de uma compra */
export function firstInvoiceMonth(card: Card, date: string): string {
  const day = fromKey(date).getDate()
  const closing = day <= card.closingDay ? date.slice(0, 7) : addMonths(date.slice(0, 7), 1)
  return card.dueDay > card.closingDay ? closing : addMonths(closing, 1)
}

export function invoiceItems(card: Card, purchases: CardPurchase[], month: string) {
  return purchases
    .filter((p) => p.cardId === card.id)
    .flatMap((p) => {
      const first = firstInvoiceMonth(card, p.date)
      for (let i = 0; i < p.installments; i++)
        if (addMonths(first, i) === month) return [{ ...p, part: i + 1, value: +(p.amount / p.installments).toFixed(2) }]
      return []
    })
}

export interface Commitment {
  key: string
  kind: 'conta' | 'assinatura' | 'fatura' | 'dívida'
  id: string
  name: string
  amount: number
  due: string
  category: string
  paid: boolean
}

/** saldo depois das parcelas já marcadas como pagas */
export function debtBalance(data: AppData, debt: Debt): number {
  const n = data.payments.filter((p) => p.key.startsWith(`dívida:${debt.id}:`)).length
  let balance = debt.balance
  for (let i = 0; i < n; i++) balance = balance * (1 + debt.rate / 100) - debt.monthly
  return Math.max(0, +balance.toFixed(2))
}

/** meses até zerar; null quando a parcela não cobre os juros */
export function monthsToPayOff(balance: number, monthly: number, rate: number): number | null {
  let rest = balance
  let months = 0
  while (rest > 0.005) {
    rest = rest * (1 + rate / 100) - monthly
    if (++months > 600) return null
  }
  return months
}

/** quanto dá para gastar por dia até o fim do mês */
export function perDay(free: number, today: string) {
  const days = Number(dayIn(today.slice(0, 7), 31).slice(8)) - Number(today.slice(8)) + 1
  return { days, value: Math.max(0, free) / days }
}

export function commitments(data: AppData, month: string): Commitment[] {
  const paid = new Set(data.payments.map((p) => p.key))
  const make = (kind: Commitment['kind'], id: string, name: string, amount: number, day: number, category: string): Commitment => {
    const key = `${kind}:${id}:${month}`
    return { key, kind, id, name, amount, due: dayIn(month, day), category, paid: paid.has(key) }
  }
  return [
    ...data.bills.filter((b) => !b.only || b.only === month).map((b) => make('conta', b.id, b.name, b.amount, b.day, b.category)),
    ...data.subscriptions
      .filter((s) => s.active && (s.cycle === 'mensal' || Number(month.slice(5)) === s.month))
      .map((s) => make('assinatura', s.id, s.name, s.amount, s.day, s.category)),
    ...data.cards.flatMap((c) => {
      const total = invoiceItems(c, data.cardPurchases, month).reduce((s, x) => s + x.value, 0)
      return total ? [make('fatura', c.id, `Fatura ${c.name}`, +total.toFixed(2), c.dueDay, 'cartão')] : []
    }),
    ...data.debts
      .filter((d) => paid.has(`dívida:${d.id}:${month}`) || debtBalance(data, d) > 0)
      .map((d) => make('dívida', d.id, d.name, d.monthly, d.day, 'dívidas')),
  ].sort((a, b) => a.due.localeCompare(b.due))
}

/** Marca ou desmarca como pago, criando ou removendo o lançamento. */
export function togglePaid(data: AppData, item: Commitment, today: string, id: string): AppData {
  const payment = data.payments.find((p) => p.key === item.key)
  if (payment)
    return {
      ...data,
      payments: data.payments.filter((p) => p !== payment),
      // lançamento vindo do extrato aconteceu de verdade: só perde o vínculo
      transactions: data.transactions.filter((t) => t.id !== payment.txId || t.importId),
    }
  return {
    ...data,
    payments: [...data.payments, { key: item.key, txId: id }],
    transactions: [...data.transactions, { id, date: today, amount: -item.amount, category: item.category, description: item.name }],
  }
}

/** contas não pagas vencidas ou que vencem nos próximos dias */
export function dueSoon(data: AppData, today: string, days = 3): Commitment[] {
  const month = today.slice(0, 7)
  const limit = addDays(today, days)
  return [month, addMonths(month, 1)].flatMap((m) => commitments(data, m)).filter((c) => !c.paid && c.due <= limit)
}

export function monthSummary(data: AppData, month: string) {
  const tx = data.transactions.filter((t) => t.date.startsWith(month) && t.category !== TRANSFER)
  const spent = -tx.filter((t) => t.amount < 0).reduce((s, t) => s + t.amount, 0)
  const received = tx.filter((t) => t.amount > 0).reduce((s, t) => s + t.amount, 0)
  const income = Math.max(data.settings.monthlyIncome, received)
  const pending = commitments(data, month).filter((c) => !c.paid).reduce((s, c) => s + c.amount, 0)
  const savings = data.settings.monthlySavings
  const byCategory = tx
    .filter((t) => t.amount < 0)
    .reduce<Record<string, number>>((acc, t) => ({ ...acc, [t.category]: (acc[t.category] ?? 0) - t.amount }), {})
  return { income, spent, pending, savings, free: income - spent - pending - savings, byCategory }
}

/** média mensal do gasto avulso (fora contas e faturas) nos 3 meses anteriores */
function variableSpending(data: AppData, month: string): number {
  const fixed = new Set([...data.payments.map((p) => p.txId), ...data.transactions.filter((t) => t.category === TRANSFER).map((t) => t.id)])
  const byMonth = [1, 2, 3]
    .map((n) => addMonths(month, -n))
    .map((m) => -data.transactions.filter((t) => t.date.startsWith(m) && t.amount < 0 && !fixed.has(t.id)).reduce((s, t) => s + t.amount, 0))
    .filter((v) => v > 0)
  if (byMonth.length) return byMonth.reduce((a, b) => a + b, 0) / byMonth.length
  return -data.transactions.filter((t) => t.date.startsWith(month) && t.amount < 0 && !fixed.has(t.id)).reduce((s, t) => s + t.amount, 0)
}

export interface Question {
  price: number
  installments: number
  /** 1 = supérfluo, 5 = essencial */
  necessity: number
  category: string
}

export type Verdict = 'liberado' | 'esperar' | 'nao'

const STEPS: Verdict[] = ['liberado', 'esperar', 'nao']
const MAX_SHARE = [0.1, 0.2, 0.35, 0.6, 0.9]

/** "Posso comprar isso?": regras fixas, com o motivo de cada uma. */
export function canBuy(data: AppData, q: Question, today: string) {
  const month = today.slice(0, 7)
  const now = monthSummary(data, month)
  if (!now.income) return null
  const perMonth = q.price / q.installments
  const reasons: string[] = []
  let level = 0
  const worsen = (to: number, why: string) => {
    level = Math.max(level, to)
    reasons.push(why)
  }

  const share = now.free > 0 ? perMonth / now.free : Infinity
  const max = MAX_SHARE[q.necessity - 1]!
  if (share > 1) worsen(q.necessity === 5 ? 1 : 2, `Não cabe no que sobra este mês (${money(Math.max(0, now.free))}).`)
  else if (share > max) worsen(share > max * 1.75 ? 2 : 1, `Consome ${Math.round(share * 100)}% do dinheiro livre; para essa necessidade o limite é ${Math.round(max * 100)}%.`)
  else reasons.push(`Consome ${Math.round(share * 100)}% do dinheiro livre do mês (${money(now.free)}).`)

  const variable = variableSpending(data, month)
  const tight: string[] = []
  for (let i = 1; i < Math.min(q.installments, 12); i++) {
    const m = addMonths(month, i)
    const fixed = commitments(data, m).reduce((s, c) => s + c.amount, 0)
    if (now.income - fixed - now.savings - variable < perMonth) tight.push(m.split('-').reverse().join('/'))
  }
  if (tight.length) worsen(Math.min(2, level + 1), `A parcela não cabe na previsão de ${tight.slice(0, 3).join(', ')}.`)

  const budget = data.categoryBudgets[q.category]
  if (budget && (now.byCategory[q.category] ?? 0) + perMonth > budget)
    worsen(q.necessity >= 4 ? level : Math.min(2, level + 1), `Estoura o orçamento de ${q.category} (${money(budget)}).`)

  const fixedNow = commitments(data, month).reduce((s, c) => s + c.amount, 0)
  if (q.necessity <= 2 && fixedNow && data.settings.emergencyReserve < fixedNow * 3)
    worsen(Math.max(level, 1), 'Sua reserva ainda cobre menos de 3 meses de contas fixas.')

  // parcela pequena não esconde um preço alto
  if (q.necessity <= 3 && q.price > now.income * 0.5)
    worsen(Math.max(level, 1), 'O preço total passa de metade da sua renda de um mês.')

  if (q.necessity <= 2 && q.price > now.income * 0.05) worsen(Math.max(level, 1), 'É um desejo caro: espere 72 horas antes de decidir.')

  return {
    verdict: STEPS[level]!,
    reasons,
    perMonth,
    freeAfter: now.free - perMonth,
    workHours: q.price / (now.income / 168),
  }
}

export const subscriptionsPerMonth = (data: AppData) =>
  data.subscriptions.filter((s) => s.active).reduce((t, s) => t + (s.cycle === 'mensal' ? s.amount : s.amount / 12), 0)

export const daysUntil = (today: string, date: string) => diffDays(today, date)
