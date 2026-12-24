import { describe, expect, it } from 'vitest'
import { categorize } from './ledger'
import { parsePdfStatement } from './pdfStatement'

// layout do extrato do Bradesco, com nomes e valores inventados
const PAGE = [
  'Bradesco Celular',
  'Nome: PESSOA EXEMPLO',
  'Extrato de: Agência: 0000 | Conta: 00000-0 | Movimentações entre: 01/01/2023 e 31/12/2023 Folha: 1/2',
  'Data Histórico Docto. Crédito (R$) Débito (R$) Saldo (R$)',
  '19/12/2022 SALDO ANTERIOR 10,00',
  '09/02/2023 EMPRESTIMO PESSOAL 1111111 1.000,00 1.010,00',
  'TRANSFERENCIA PIX',
  '2222222 -900,00 110,00',
  'DES: Pessoa Exemplo 09/02',
  'ENCARGOS LIMITE DE CRED',
  '03/05/2023 3333333 -0,52 109,48',
  'ENCARGO - 08,00%',
  'APLIC.INVEST FACIL 4444444 -100,00 9,48',
  'Total 1.000,00 -1.000,52 9,48',
  'Extrato de: Agência: 0000 | Conta: 00000-0 | Últimos Lançamentos Folha: 2/2',
  'Extrato Inexistente.',
]

describe('extrato em PDF do Bradesco', () => {
  it('junta o histórico às linhas de valor, carrega a data e confere os saldos', () => {
    const s = parsePdfStatement(PAGE)!
    expect(s.rows.map((r) => [r.date, r.amount, r.description])).toEqual([
      ['2023-02-09', 1000, 'EMPRESTIMO PESSOAL'],
      ['2023-02-09', -900, 'TRANSFERENCIA PIX DES: Pessoa Exemplo'],
      ['2023-05-03', -0.52, 'ENCARGOS LIMITE DE CRED ENCARGO - 08,00%'],
      ['2023-05-03', -100, 'APLIC.INVEST FACIL'],
    ])
    expect([s.mismatches, s.balance]).toEqual([0, { value: 9.48, date: '2023-05-03' }])
    expect(s.rows.map((r) => categorize(r.description, []))).toEqual(['empréstimo', 'outros', 'taxas', 'transferência'])
  })

  it('avisa quando o saldo não fecha e não aceita outro documento', () => {
    expect(parsePdfStatement(PAGE.filter((l) => !l.startsWith('09/02/2023')))!.mismatches).toBe(1)
    expect(parsePdfStatement(['Extrato qualquer', '01/01/2023 Compra 123 -1,00 9,00'])).toBeNull()
    expect(parsePdfStatement(['Bradesco Celular', 'Extrato Inexistente.'])).toBeNull()
  })
})
