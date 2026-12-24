// Lê extratos de conta corrente em OFX ou CSV.

export interface StatementRow {
  date: string
  /** negativo = saída */
  amount: number
  description: string
  /** identificador do banco, quando o arquivo traz */
  bankId?: string
  /** categoria do banco, já no nome usado pelo app */
  category?: string
}

/** categorias que o CSV do Nubank traz; códigos internos ficam de fora */
const BANK_CATEGORIES: Record<string, string> = {
  supermercado: 'mercado', restaurante: 'alimentacao', educacao: 'estudos', charge: 'taxas', tax_foreign: 'taxas',
  casa: 'casa', servicos: 'servicos', transporte: 'transporte', saude: 'saude', lazer: 'lazer', eletronicos: 'eletronicos',
  vestuario: 'vestuario', viagem: 'viagem',
}
const ACCENTED: Record<string, string> = { alimentacao: 'alimentação', servicos: 'serviços', saude: 'saúde', eletronicos: 'eletrônicos', vestuario: 'vestuário' }

export interface Statement {
  rows: StatementRow[]
  /** saldo informado pelo banco (OFX de conta e CSV do Banco do Brasil) */
  balance?: { value: number; date: string }
  /** lançamentos que não fecham com o saldo impresso; ausente quando o arquivo não permite conferir */
  mismatches?: number
  /** quando o arquivo diz o que é; muitos CSVs não dizem */
  kind?: 'conta' | 'cartao'
}

const UNKNOWN = 'Não reconheci o arquivo. Exporte o extrato da conta em OFX ou CSV.'
const MAX_ROWS = 3000

/** bancos brasileiros costumam exportar em Windows-1252 */
export function decodeStatement(bytes: ArrayBuffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return new TextDecoder('windows-1252').decode(bytes)
  }
}

const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()

function isoDate(year: number, month: number, day: number): string | null {
  const d = new Date(year, month - 1, day, 12)
  if (d.getFullYear() !== year || d.getMonth() !== month - 1 || d.getDate() !== day) return null
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

function parseDate(text: string): string | null {
  const s = text.trim()
  const br = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})\b/)
  if (br) return isoDate(Number(br[3]!.length === 2 ? `20${br[3]}` : br[3]), Number(br[2]), Number(br[1]))
  // a Caixa escreve 20240102
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/) ?? s.match(/^(\d{4})(\d{2})(\d{2})$/)
  return iso ? isoDate(Number(iso[1]), Number(iso[2]), Number(iso[3])) : null
}

/** "1.234,56", "-1234.56", "R$ 10,00 D", "(12,00)" */
export function parseAmount(raw: string): number | null {
  let s = raw.replace(/r\$|\s/gi, '')
  const negative = /^-|-$|d$|^\(.*\)$/i.test(s)
  s = s.replace(/^[(+-]+|[)dc-]+$/gi, '')
  const comma = s.lastIndexOf(',')
  const dot = s.lastIndexOf('.')
  if (comma >= 0 && dot >= 0) s = comma > dot ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '')
  else if (comma >= 0) s = /^\d{1,3}(,\d{3}){2,}$/.test(s) ? s.replace(/,/g, '') : s.replace(',', '.')
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '')
  if (!/^\d+(\.\d+)?$/.test(s)) return null
  return (negative ? -1 : 1) * Math.round(Number(s) * 100) / 100
}

/** linhas de "saldo do dia" aparecem no meio de alguns extratos */
const isBalanceLine = (description: string) => /^s ?a ?l ?d ?o\b/.test(plain(description))

const entities: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
const unescape = (s: string) => s.replace(/&(amp|lt|gt|quot|apos);/g, (_, name: string) => entities[name]!)

function parseOfx(text: string): Statement {
  const card = /<CCSTMTRS>|<CREDITCARDMSGSRSV1>/i.test(text)
  // OFX 1.x não fecha as tags: o valor vai até o fim da linha ou a próxima tag
  const tag = (block: string, name: string) => unescape(block.match(new RegExp(`<${name}>([^<\\r\\n]*)`, 'i'))?.[1]?.trim() ?? '')
  const date = (value: string) => {
    const m = value.match(/^(\d{4})(\d{2})(\d{2})/)
    return m ? isoDate(Number(m[1]), Number(m[2]), Number(m[3])) : null
  }
  const amount = (value: string) => (/^[+-]?\d+([.,]\d+)?$/.test(value) ? Math.round(Number(value.replace(',', '.')) * 100) / 100 : null)

  const rows = text.split(/<STMTTRN>/i).slice(1).flatMap((part): StatementRow[] => {
    const block = part.split(/<\/STMTTRN>|<\/BANKTRANLIST>/i)[0]!
    const when = date(tag(block, 'DTPOSTED'))
    const value = amount(tag(block, 'TRNAMT'))
    const name = tag(block, 'NAME')
    const memo = tag(block, 'MEMO')
    const description = (name && memo && name !== memo ? `${name} - ${memo}` : memo || name).slice(0, 140)
    if (!when || !value || isBalanceLine(description)) return []
    return [{ date: when, amount: value, description, bankId: tag(block, 'FITID') || undefined }]
  })
  const ledger = text.split(/<LEDGERBAL>/i)[1]
  const value = ledger ? amount(tag(ledger, 'BALAMT')) : null
  const asOf = ledger ? date(tag(ledger, 'DTASOF')) : null
  // no cartão o "saldo" é a dívida, que o app calcula pelas compras
  if (card) return { rows, kind: 'cartao' }
  return { rows, kind: 'conta', balance: value !== null && asOf ? { value, date: asOf } : undefined }
}

function cells(text: string, delimiter: string): string[][] {
  const table: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!
    if (quoted) {
      if (c !== '"') cell += c
      else if (text[i + 1] === '"') cell += text[++i]
      else quoted = false
    } else if (c === '"' && !cell.trim()) quoted = true
    else if (c === delimiter) {
      row.push(cell.trim())
      cell = ''
    } else if (c === '\n') {
      row.push(cell.trim())
      table.push(row)
      row = []
      cell = ''
    } else if (c !== '\r') cell += c
  }
  if (cell || row.length) table.push([...row, cell.trim()])
  return table
}

function parseCsv(text: string): Statement {
  for (const delimiter of [';', ',', '\t']) {
    const table = cells(text, delimiter)
    for (let h = 0; h < Math.min(20, table.length); h++) {
      const header = table[h]!.map(plain)
      const find = (pattern: RegExp) => header.findIndex((name) => pattern.test(name))
      const date = find(/^(data|date)(\b|_)/)
      const value = find(/^(valor|amount|value)\b/)
      const credit = find(/^(credito|entrada)/)
      const debit = find(/^(debito|saida)/)
      if (date < 0 || (value < 0 && (credit < 0 || debit < 0))) continue
      // o CSV de cartão do Nubank é "date,title,amount"
      const kind = header.includes('title') && header.includes('amount') ? 'cartao' : undefined
      const texts = header.flatMap((name, i) => (/^(descricao|historico|lancamento|memo|detalhe|title|estabelecimento)/.test(name) && i !== date ? [i] : []))
      const id = find(/^(identificador|fitid|id$)/)
      const category = find(/^(category|categoria)$/)
      // coluna "D" ou "C" com o valor sempre positivo (Caixa)
      const direction = find(/^deb_?cred|^d\/c$/)

      const rows = table.slice(h + 1).flatMap((line): StatementRow[] => {
        const when = parseDate(line[date] ?? '')
        let amount: number | null = null
        if (value >= 0) amount = parseAmount(line[value] ?? '')
        else {
          const out = parseAmount(line[debit] ?? '')
          amount = out ? -Math.abs(out) : parseAmount(line[credit] ?? '')
        }
        const side = line[direction]?.toUpperCase()
        if (amount && (side === 'D' || side === 'C')) amount = side === 'D' ? -Math.abs(amount) : Math.abs(amount)
        const bank = BANK_CATEGORIES[plain(line[category] ?? '')]
        const description = [...new Set(texts.map((i) => line[i] ?? '').filter(Boolean))].join(' - ').slice(0, 140)
        if (!when || !amount || isBalanceLine(description)) return []
        return [{ date: when, amount, description, bankId: (id >= 0 && line[id]) || undefined, ...(bank ? { category: ACCENTED[bank] ?? bank } : {}) }]
      })
      // o Banco do Brasil fecha o CSV com "Saldo Anterior" e "S A L D O": só vale se a conta bater
      const line = (name: string) => table.find((cells) => cells.some((c) => plain(c) === name))
      const before = parseAmount(line('saldo anterior')?.[value] ?? '')
      const last = line('s a l d o')
      const closing = parseAmount(last?.[value] ?? '')
      const asOf = parseDate(last?.[date] ?? '')
      const cents = (v: number) => Math.round(v * 100)
      if (before !== null && closing !== null && asOf && cents(before) + rows.reduce((s, r) => s + cents(r.amount), 0) === cents(closing))
        return { rows, kind: 'conta', balance: { value: closing, date: asOf }, mismatches: 0 }
      return { rows, kind }
    }
  }
  throw new Error(UNKNOWN)
}

export function parseStatement(text: string): Statement {
  const statement = /<OFX>/i.test(text) ? parseOfx(text) : parseCsv(text.replace(/^\uFEFF/, ''))
  if (!statement.rows.length) throw new Error('Não encontrei lançamentos no arquivo.')
  if (statement.rows.length > MAX_ROWS) throw new Error(`O arquivo tem mais de ${MAX_ROWS} lançamentos. Exporte um período menor.`)
  return statement
}
