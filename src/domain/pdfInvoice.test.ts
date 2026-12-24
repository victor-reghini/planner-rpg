import { describe, expect, it } from 'vitest'
import { invoiceRows } from './invoice'
import { parseInvoiceLines, toLines } from './pdfInvoice'

describe('fatura em PDF', () => {
  it('monta as linhas pela posição do texto', () => {
    const at = (str: string, x: number, y: number) => ({ str, x, y, width: str.length * 5 })
    expect(toLines([at('10,00', 200, 700), at('05/01', 10, 701), at('Loja', 50, 700), at('Total', 10, 600), at(' ', 40, 600)])).toEqual(['05/01 Loja 10,00', 'Total'])
  })

  it('lê datas com o mês por extenso, final do cartão, menos tipográfico e o total', () => {
    const r = parseInvoiceLines(
      [
        'Olá, sua fatura chegou',
        'Data do vencimento: 10 JAN 2026',
        'Total desta fatura R$ 1.310,40',
        'TRANSAÇÕES DE 03 DEZ A 03 JAN',
        '05 DEZ •••• 1234 Supermercado Bom R$ 1.200,00',
        '20 DEZ •••• 1234 Loja Tech - Parcela 2/5 R$ 110,40',
        '02 JAN Estorno Loja −R$ 20,00',
        '03 JAN Pagamento em 03 JAN −R$ 900,00',
        '02 JAN Cantina R$ 20,00',
      ],
      '2026-03-01',
    )
    expect(r.due).toBe('2026-01-10')
    expect(r.total).toBe(1310.4)
    expect(r.rows.map((x) => [x.date, x.amount, x.description])).toEqual([
      ['2025-12-05', 1200, 'Supermercado Bom'],
      ['2025-12-20', 110.4, 'Loja Tech - Parcela 2/5'],
      ['2026-01-02', -20, 'Estorno Loja'],
      ['2026-01-03', -900, 'Pagamento em 03 JAN'],
      ['2026-01-02', 20, 'Cantina'],
    ])
    expect(-invoiceRows(r.rows).reduce((s, x) => s + x.amount, 0)).toBeCloseTo(1310.4)
  })

  it('lê duas colunas, parcela sem a palavra, valor em dólar e ignora as próximas faturas', () => {
    const r = parseInvoiceLines(
      [
        'Vencimento 15/03/2026 Pagamento mínimo R$ 100,00',
        '02/03 LOJA ABC 03/10 45,90 04/03 POSTO SOL 100,00',
        '05/03 APP STORE US$ 10,00 R$ 57,30',
        '01/02 a 28/02 juros 12,50%',
        'Compras parceladas - próximas faturas',
        '02/03 LOJA ABC 04/10 45,90',
      ],
      '2026-03-01',
    )
    expect(r.rows.map((x) => [x.date, x.amount, x.description])).toEqual([
      ['2026-03-02', 45.9, 'LOJA ABC 03/10'],
      ['2026-03-04', 100, 'POSTO SOL'],
      ['2026-03-05', 57.3, 'APP STORE US$ 10,00'],
    ])
  })

  it('lê só a lista de lançamentos quando a fatura tem um resumo cheio de datas e valores', () => {
    const r = parseInvoiceLines(
      [
        'Resumo da fatura',
        'Vencimento',
        'Saldo fatura anterior R$ 500,00',
        'fevereiro',
        '10/02/2026 Pagamentos/Créditos R$ -500,00',
        'Fechamento da próxima fatura 26/02/2026 Valor original R$ 2.000,00',
        'Melhor data de compra 27/02/2026 Juros e encargos R$ 900,00',
        'Lançamentos nesta fatura',
        'Data Descrição País Valor',
        'SALDO FATURA ANTERIOR BR R$ 500,00',
        'Pagamentos/Créditos',
        '05/01 PGTO DEBITO CONTA BR R$ -500,00',
        'Restaurantes',
        '15/01 CANTINA CENTRAL CIDADE BR R$ 40,00',
        'Supermercados',
        '16/01 ARMAZEM SUL PARC 01/02 CIDADE BR R$ 60,00',
        'Outros lançamentos',
        '29/01 ENCARGOS FINANC ROTATIVO R$ 5,00',
        'Total da Fatura R$ 105,00',
        '01/02 Simulação de parcelamento R$ 30,00',
      ],
      '2026-12-24',
    )
    expect(r.due).toBe('2026-02-10')
    expect(r.rows.map((x) => [x.date, x.amount, x.description, x.category])).toEqual([
      ['2026-01-05', -500, 'PGTO DEBITO CONTA', undefined],
      ['2026-01-15', 40, 'CANTINA CENTRAL CIDADE', 'alimentação'],
      ['2026-01-16', 60, 'ARMAZEM SUL PARC 01/02 CIDADE', 'mercado'],
      ['2026-01-29', 5, 'ENCARGOS FINANC ROTATIVO', undefined],
    ])
    expect(-invoiceRows(r.rows).reduce((s, x) => s + x.amount, 0)).toBe(r.total)
  })
})
