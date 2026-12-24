import { describe, expect, it } from 'vitest'
import { monthSummary, togglePaid, commitments } from './finance'
import { accountBalance, applyImport, cashflow, categorize, monthReport, planImport, setBalance } from './ledger'
import { emptyData } from './seed'
import { decodeStatement, parseAmount, parseStatement } from './statement'
import type { AppData } from './types'

const trn = (date: string, amount: string, id: string, memo: string) => `<STMTTRN>\n<TRNTYPE>OTHER\n<DTPOSTED>${date}120000[-3:BRT]\n<TRNAMT>${amount}\n<FITID>${id}\n<MEMO>${memo}\n</STMTTRN>`
const ofx = (...rows: string[]) =>
  `OFXHEADER:100\nCHARSET:1252\n\n<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST>\n${rows.join('\n')}\n</BANKTRANLIST><LEDGERBAL>\n<BALAMT>1500,50\n<DTASOF>20260310\n</LEDGERBAL></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`

const FILE = ofx(
  trn('20260302', '3000.00', 'a', 'Salário Empresa'),
  trn('20260305', '-1200.00', 'b', 'Pix enviado - Imobiliária'),
  trn('20260306', '-45,90', 'c', 'SUPERMERCADO BOM &amp; BARATO'),
  trn('20260307', '-500.00', 'd', 'Aplicação RDB'),
  trn('20260307', '0.00', 'e', 'SALDO DO DIA'),
  trn('20260308', '-45,90', 'f', 'SUPERMERCADO BOM &amp; BARATO'),
)

let n = 0
const makeId = () => `id${++n}`
const base = (): AppData => ({ ...emptyData(), accounts: [{ id: 'acc', name: 'Banco' }] })
const load = (data: AppData, text = FILE) => {
  const s = parseStatement(text)
  return applyImport(data, 'acc', planImport(data, 'acc', s.rows), s.balance, makeId)
}

describe('leitura de extratos', () => {
  it('entende OFX sem tags de fechamento, com vírgula, entidades e saldo', () => {
    const s = parseStatement(FILE)
    expect(s.rows).toHaveLength(5)
    expect(s.rows[2]).toEqual({ date: '2026-03-06', amount: -45.9, description: 'SUPERMERCADO BOM & BARATO', bankId: 'c' })
    expect(s.balance).toEqual({ value: 1500.5, date: '2026-03-10' })
  })

  it('entende os CSVs com vírgula, com ponto e vírgula e com colunas de crédito e débito', () => {
    expect(parseStatement('Data,Valor,Identificador,Descrição\n02/03/2026,-30.50,xyz,"Compra, débito"').rows).toEqual([
      { date: '2026-03-02', amount: -30.5, description: 'Compra, débito', bankId: 'xyz' },
    ])
    const inter = ' Extrato\nPeríodo;01/03 a 31/03\n\nData Lançamento;Histórico;Descrição;Valor;Saldo\n03/03/2026;Pix enviado;Ana;-1.234,56;10,00\n03/03/2026;Saldo do dia;;10,00;10,00'
    expect(parseStatement(inter).rows).toEqual([{ date: '2026-03-03', amount: -1234.56, description: 'Pix enviado - Ana', bankId: undefined }])
    expect(parseStatement('Data;Histórico;Crédito;Débito\n2026-03-04;Depósito;100,00;\n2026-03-05;Saque;;50,00').rows.map((r) => r.amount)).toEqual([100, -50])
  })

  it('entende o TXT da Caixa, com data AAAAMMDD e coluna de débito ou crédito', () => {
    const caixa = '"Conta";"Data_Mov";"Nr_Doc";"Historico";"Valor";"Deb_Cred"\n"000";"20240102";"000000";"SALDO DIA";"0.00";"C"\n"000";"20240103";"000000";"DEB IOF";"1.50";"D"\n"000";"20240104";"123456";"CRED PIX";"20.00";"C"'
    expect(parseStatement(caixa).rows.map((r) => [r.date, r.amount])).toEqual([['2024-01-03', -1.5], ['2024-01-04', 20]])
    expect(categorize('DEB IOF', [])).toBe('taxas')
  })

  it('usa a categoria do banco quando não sabe outra melhor', () => {
    const [a, b, c] = parseStatement('date,category,title,amount\n2024-01-02,restaurante,Cantina,10\n2024-01-03,payment,Loja,10\n2024-01-04,supermercado,Uber,10').rows
    expect([a!.category, b!.category, c!.category]).toEqual(['alimentação', undefined, 'mercado'])
    expect([categorize('Cantina', [], a!.category), categorize('Uber', [], c!.category)]).toEqual(['alimentação', 'transporte'])
  })

  it('lê valores e textos nos formatos comuns', () => {
    expect(['R$ 1.234,56', '1,234.56', '-10', '10,00 D', '10,00 C', '(12,00)', '1.500', 'abc'].map(parseAmount)).toEqual([1234.56, 1234.56, -10, -10, 10, -12, 1500, null])
    expect(decodeStatement(new Uint8Array([0x53, 0x61, 0x6c, 0xe1, 0x72, 0x69, 0x6f]).buffer)).toBe('Salário')
  })

  it('reconhece fatura de cartão e recusa arquivo desconhecido', () => {
    expect(parseStatement('date,title,amount\n2026-03-01,Loja,10').kind).toBe('cartao')
    expect(() => parseStatement('nome;idade\nAna;30')).toThrow(/Não reconheci/)
  })
})

describe('conciliação e saldos', () => {
  it('importa uma vez só, mesmo reimportando um período que se sobrepõe', () => {
    const once = load(base())
    expect(once.transactions).toHaveLength(5)
    const twice = load(once)
    expect(twice.transactions).toHaveLength(5)
    expect(planImport(twice, 'acc', parseStatement(FILE).rows).every((i) => i.status === 'repetido')).toBe(true)
  })

  it('aproveita o lançamento feito à mão e dá baixa na conta a pagar', () => {
    const data = base()
    data.bills = [{ id: 'al', name: 'Aluguel', amount: 1200, day: 5, category: 'moradia' }]
    data.transactions = [{ id: 'm', date: '2026-03-07', amount: -45.9, category: 'feira', description: 'compras' }]
    const next = load(data)
    expect(next.transactions).toHaveLength(5)
    expect(next.transactions.find((t) => t.id === 'm')).toMatchObject({ date: '2026-03-06', accountId: 'acc', category: 'feira' })
    const rent = commitments(next, '2026-03').find((c) => c.name === 'Aluguel')!
    expect(rent.paid).toBe(true)
    // desfazer a baixa não apaga o que veio do banco
    expect(togglePaid(next, rent, '2026-03-10', 'x').transactions).toHaveLength(5)
  })

  it('parte do saldo do banco e soma o que vier depois', () => {
    let data = load(base())
    expect(accountBalance(data, data.accounts[0]!)).toBe(1500.5)
    data = { ...data, transactions: [...data.transactions, { id: 'n', date: '2026-03-10', amount: -0.5, category: 'outros', description: '', accountId: 'acc' }, { id: 'o', date: '2026-03-01', amount: -99, category: 'outros', description: '', accountId: 'acc' }] }
    expect(accountBalance(data, data.accounts[0]!)).toBe(1500)
    data = setBalance(data, 'acc', 200, '2026-03-10')
    expect(accountBalance(data, data.accounts[0]!)).toBe(200)
  })

  it('categoriza por regra e aprende com o que você corrigiu', () => {
    expect([categorize('Pagamento de fatura', []), categorize('MERCADO LIVRE', []), categorize('Uber *Trip', []), categorize('IMPOSTO', [])]).toEqual(['cartão', 'outros', 'transporte', 'outros'])
    const history = [{ id: '1', date: '2026-01-01', amount: -1, category: 'pet', description: 'COBASI 123' }]
    expect(categorize('Cobasi 987', history)).toBe('pet')
  })

  it('o relatório e o resumo ignoram transferências', () => {
    const data = load(base())
    const r = monthReport(data, '2026-03')
    expect([r.received, r.spent, r.net]).toEqual([3000, 1291.8, 1708.2])
    expect(r.categories.map((c) => c.name)).toContain('mercado')
    expect(monthSummary(data, '2026-03').spent).toBeCloseTo(1291.8)
    expect(cashflow(data, '2026-04', 3).map((f) => f.spent)).toEqual([0, 1291.8, 0])
  })
})
