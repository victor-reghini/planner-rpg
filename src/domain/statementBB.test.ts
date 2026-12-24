import { describe, expect, it } from 'vitest'
import { categorize } from './ledger'
import { parseStatement } from './statement'

// layout do CSV do Banco do Brasil, com nomes e valores inventados
const file = (closing: string) =>
  [
    '"Data","Lançamento","Detalhes","N° documento","Valor","Tipo Lançamento"',
    '"30/06/2025","Saldo Anterior","","","100,00",""',
    '"02/07/2025","Compra com Cartão","02/07 10:00 LOJA EXEMPLO","111","-30,00","Saída"',
    '"02/07/2025","BB Rende Fácil","Rende Facil","222","-50,00","Saída"',
    '"02/07/2025","Saldo do dia","","","20,00",""',
    '"05/07/2025","Pagto cartão crédito","CARTAO EXEMPLO","333","-10,00","Saída"',
    `"31/07/2025","S A L D O","","","${closing}",""`,
  ].join('\n')

describe('CSV do Banco do Brasil', () => {
  it('ignora as linhas de saldo e usa o saldo final quando a conta fecha', () => {
    const s = parseStatement(file('10,00'))
    expect(s.rows.map((r) => r.amount)).toEqual([-30, -50, -10])
    expect([s.balance, s.mismatches]).toEqual([{ value: 10, date: '2025-07-31' }, 0])
    expect(s.rows.slice(1).map((r) => categorize(r.description, []))).toEqual(['transferência', 'cartão'])
  })

  it('não informa saldo que não fecha', () => {
    expect(parseStatement(file('999,00')).balance).toBeUndefined()
  })
})
