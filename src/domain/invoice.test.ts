import { describe, expect, it } from 'vitest'
import { commitments, invoiceItems, monthSummary } from './finance'
import { applyInvoice, guessInvoiceMonth, installment, invoiceRows, planInvoice } from './invoice'
import { monthReport } from './ledger'
import { emptyData } from './seed'
import { parseStatement } from './statement'
import type { AppData, Card } from './types'

const card: Card = { id: 'c', name: 'Roxo', limit: 5000, closingDay: 3, dueDay: 10 }
let n = 0
const makeId = () => `id${++n}`
const base = (): AppData => ({ ...emptyData(), cards: [card] })
const csv = (...lines: string[]) => invoiceRows(parseStatement(['date,title,amount', ...lines].join('\n')).rows)
const load = (data: AppData, rows: ReturnType<typeof csv>, month: string) => applyInvoice(data, card, month, planInvoice(data, card, rows, month), makeId)
const total = (data: AppData, month: string) => +invoiceItems(card, data.cardPurchases, month).reduce((s, x) => s + x.value, 0).toFixed(2)

const MARCH = csv('2026-02-10,Supermercado Bom,300.00', '2026-02-15,Loja Tech - Parcela 2/4,100.00', '2026-02-20,Netflix.com,44.90', '2026-02-25,Estorno Loja,-20.00', '2026-02-26,Pagamento recebido,-999.00')

describe('fatura do cartão', () => {
  it('normaliza o sinal de cada banco e tira o pagamento da fatura anterior', () => {
    expect(MARCH.map((r) => r.amount)).toEqual([-300, -100, -44.9, 20])
    const ofx = '<OFX><CCSTMTRS><STMTTRN><DTPOSTED>20260210<TRNAMT>-50.00<MEMO>Padaria</STMTTRN><STMTTRN><DTPOSTED>20260211<TRNAMT>-10.00<MEMO>Uber</STMTTRN><STMTTRN><DTPOSTED>20260212<TRNAMT>60.00<MEMO>Pagamento efetuado</STMTTRN></CCSTMTRS></OFX>'
    const parsed = parseStatement(ofx)
    expect(parsed.kind).toBe('cartao')
    expect(invoiceRows(parsed.rows).map((r) => r.amount)).toEqual([-50, -10])
    expect(guessInvoiceMonth(card, MARCH, '2026-03-20')).toBe('2026-03')
  })

  it('reconhece parcelas sem confundir outros números', () => {
    expect(installment('Loja - Parcela 3/10')).toEqual({ name: 'Loja', part: 3, of: 10 })
    expect(installment('MAGAZINE 01/12')).toEqual({ name: 'MAGAZINE', part: 1, of: 12 })
    expect([installment('Posto 24/7 Centro').of, installment('Voo 15/03').of]).toEqual([1, 1])
  })

  it('projeta as parcelas que faltam e não as repete na fatura seguinte', () => {
    let data = load(base(), MARCH, '2026-03')
    expect([total(data, '2026-02'), total(data, '2026-03'), total(data, '2026-04'), total(data, '2026-05'), total(data, '2026-06')]).toEqual([0, 424.9, 100, 100, 0])
    expect(invoiceItems(card, data.cardPurchases, '2026-04')[0]).toMatchObject({ part: 3, of: 4 })

    // reimportar não duplica
    expect(load(data, MARCH, '2026-03').cardPurchases).toHaveLength(4)

    const april = csv('2026-03-15,Loja Tech - Parcela 3/4,100.00', '2026-03-12,Farmacia,30.00')
    expect(planInvoice(data, card, april, '2026-04').map((i) => i.status)).toEqual(['repetido', 'novo'])
    data = load(data, april, '2026-04')
    expect(total(data, '2026-04')).toBe(130)
  })

  it('aproveita a compra lançada à mão e dá baixa na assinatura', () => {
    const data = base()
    data.subscriptions = [{ id: 'n', name: 'Netflix', amount: 44.9, cycle: 'mensal', day: 20, category: 'assinaturas', active: true }]
    data.cardPurchases = [{ id: 'm', cardId: 'c', date: '2026-02-11', amount: 300, installments: 1, description: 'compras do mês', category: 'feira' }]
    const next = load(data, MARCH, '2026-03')
    expect(next.cardPurchases.filter((p) => p.amount === 300 && p.installments === 1)).toEqual([expect.objectContaining({ id: 'm', category: 'feira', invoice: '2026-03' })])
    expect(commitments(next, '2026-02').find((c) => c.name === 'Netflix')!.paid).toBe(true)
    expect(next.transactions).toEqual([])
  })

  it('liga o pagamento do extrato à fatura e abre por categoria', () => {
    const data = base()
    data.transactions = [{ id: 'pg', date: '2026-03-10', amount: -424.9, category: 'cartão', description: 'Pagamento de fatura' }]
    const next = load(data, MARCH, '2026-03')
    expect(next.payments).toEqual([{ key: 'fatura:c:2026-03', txId: 'pg' }])
    const report = monthReport(next, '2026-03')
    expect(report.spent).toBe(424.9)
    expect(report.categories.reduce((s, c) => s + c.value, 0)).toBeCloseTo(424.9)
    expect(report.categories.map((c) => c.name)).toEqual(expect.arrayContaining(['mercado', 'assinaturas']))
    expect(report.categories.map((c) => c.name)).not.toContain('cartão')
    expect(monthSummary(next, '2026-03').byCategory.mercado).toBeGreaterThan(280)
  })

  it('mantém como cartão o que foi pago além das compras conhecidas', () => {
    const data = load(base(), csv('2026-02-10,Supermercado,100.00'), '2026-03')
    data.transactions = [{ id: 'pg', date: '2026-03-10', amount: -150, category: 'cartão', description: 'Fatura' }]
    data.payments = [{ key: 'fatura:c:2026-03', txId: 'pg' }]
    expect(monthSummary(data, '2026-03').byCategory).toEqual({ mercado: 100, 'cartão': 50 })
  })

  it('reconhece a parcela seguinte mesmo quando os centavos da divisão ficaram na primeira', () => {
    const first = load(base(), csv('2026-02-10,Loja Grande - Parcela 1/10,12.38', '2026-02-11,Loja Grande - Parcela 1/10,7.19'), '2026-03')
    const next = planInvoice(first, card, csv('2026-02-10,Loja Grande - Parcela 2/10,12.31', '2026-02-11,Loja Grande - Parcela 2/10,7.12'), '2026-04')
    expect(next.map((i) => i.status)).toEqual(['repetido', 'repetido'])
    expect(new Set(next.map((i) => i.matchId)).size).toBe(2)
  })
})
