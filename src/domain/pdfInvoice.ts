// Lê as compras do texto de uma fatura em PDF. Cada banco monta a sua, então a regra é genérica:
// data, descrição e valor na mesma linha. A prévia mostra o total impresso para conferir.
import type { StatementRow } from './statement'

export interface PdfText {
  str: string
  x: number
  y: number
  width: number
}

/** junta os pedaços de texto de uma página em linhas, de cima para baixo */
export function toLines(items: PdfText[]): string[] {
  const lines: PdfText[][] = []
  for (const item of items.filter((i) => i.str.trim()).sort((a, b) => b.y - a.y || a.x - b.x)) {
    const line = lines[lines.length - 1]
    if (line && Math.abs(line[0]!.y - item.y) <= 3) line.push(item)
    else lines.push([item])
  }
  return lines.map((line) => {
    let text = ''
    let end = 0
    for (const item of line.sort((a, b) => a.x - b.x)) {
      text += (text && item.x - end > 1 ? ' ' : '') + item.str
      end = item.x + item.width
    }
    return text.replace(/\s+/g, ' ').trim()
  })
}

export interface PdfInvoice {
  /** como impresso: compra positiva, crédito negativo */
  rows: StatementRow[]
  due?: string
  /** total a pagar impresso */
  total?: number
  /** soma só das compras, quando a fatura separa (Inter); `total` é então o que falta pagar */
  spent?: number
}

const MONTHS = ['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ']
const NAMES = MONTHS.join('|')
const DAY = `\\d{2} de (?:${NAMES})\\.? \\d{4}|\\d{2}\\/\\d{2}(?:\\/\\d{4}|\\/\\d{2})?|\\d{2} (?:${NAMES})(?: \\d{4})?`
const MONEY = '\\d{1,3}(?:\\.\\d{3})*,\\d{2}'
// o valor precisa fechar a linha ou vir antes de outra data (faturas em duas colunas)
const ENTRY = new RegExp(`(?:^|\\s)(${DAY})\\s+(.+?)\\s+(-\\s?)?(?:R\\$\\s?)?(-\\s?)?(${MONEY})(\\s?-|\\s?CR)?(?=\\s*$|\\s+(?:${DAY})\\s)`, 'gi')
const UPCOMING = /compras parceladas\s*[-:]?\s*pr[óo]ximas faturas/i

// onde começa a lista de lançamentos: o que vem antes é resumo, limites e encargos, também com datas e valores
const LIST_START = /^lan[çc]amentos\b.*\bfatura\b|^data\s+(descri[çc][ãa]o|hist[óo]rico|lan[çc]amento|movimenta[çc][ãa]o).*\bvalor\b/i
const LIST_END = /^total (desta|da) fatura/i
/** títulos que separam as compras por tipo (Ourocard), no nome de categoria do app */
const SECTIONS: Record<string, string> = {
  restaurantes: 'alimentação', supermercados: 'mercado', 'saúde': 'saúde', lazer: 'lazer', 'serviços': 'serviços',
  transporte: 'transporte', 'vestuário': 'vestuário', 'educação': 'estudos', viagens: 'viagem',
}

const pad = (n: number) => String(n).padStart(2, '0')

function toDate(text: string, reference: string): string | null {
  const [, d, m, y] = text.toUpperCase().match(/^(\d{1,2})(?:\/|\s+(?:DE\s+)?)(\d{2}|[A-Z]{3})[A-ZÇ]*\.?(?:(?:\/|\s+(?:DE\s+)?)(\d{4}|\d{2}))?$/) ?? []
  if (!d || !m) return null
  const month = /\d/.test(m) ? Number(m) : MONTHS.indexOf(m) + 1
  let year = y ? Number(y.length === 2 ? `20${y}` : y) : Number(reference.slice(0, 4))
  // sem ano na linha: é o último dia com esse nome antes do vencimento
  if (!y && `${year}-${pad(month)}-${pad(Number(d))}` > reference) year--
  const date = new Date(year, month - 1, Number(d), 12)
  return date.getMonth() === month - 1 ? `${year}-${pad(month)}-${pad(Number(d))}` : null
}

const amount = (text: string) => Math.round(Number(text.replace(/\./g, '').replace(',', '.')) * 100) / 100

/** `listed`: as linhas já são só a lista de lançamentos, então ela acaba no total e os títulos valem */
function readEntries(lines: string[], reference: string, listed: boolean): StatementRow[] {
  const rows: StatementRow[] = []
  const country = listed && lines.some((l) => /^data\b.*\bpa[íi]s\b/i.test(l))
  // o Inter tem a coluna "Beneficiário", vazia como "-", e marca crédito com "+"
  const payee = listed && lines.some((l) => /^data\b.*\bbenefici[áa]rio\b/i.test(l))
  let category: string | undefined
  for (let line of lines) {
    if (payee) line = line.replace(/\s-(?=\s(?:\+\s?)?R\$)/, '').replace(/\s\+\s?(?=R\$)/, ' -')
    if (listed && LIST_END.test(line)) break
    if (listed && /^[a-zà-ú /]{3,30}$/i.test(line)) category = SECTIONS[line.toLowerCase()]
    const stop = line.search(UPCOMING)
    for (const m of (stop < 0 ? line : line.slice(0, stop)).matchAll(ENTRY)) {
      const [, day, rest, minus, minus2, value, after] = m
      // o final do cartão antes do nome e a coluna de país depois não fazem parte dele
      let description = rest!.replace(/^(?:[•*.·]{2,}\s?\d{4}\s+)/, '').trim()
      if (country) description = description.replace(/\s+[A-Z]{2}$/, '')
      description = description.slice(0, 140)
      const date = toDate(day!, reference)
      if (!date || !/[a-zà-ú]{2}/i.test(description) || /^(saldo|total|subtotal|limite|vencimento|fechamento|pagamento m[íi]nimo)\b/i.test(description)) continue
      const credit = Boolean(minus || minus2 || after)
      if (amount(value!)) rows.push({ date, amount: credit ? -amount(value!) : amount(value!), description, ...(category ? { category } : {}) })
    }
    // o que vem depois são parcelas de faturas futuras, que o app já projeta
    if (stop >= 0) break
  }
  return rows
}

export function parseInvoiceLines(raw: string[], today: string): PdfInvoice {
  const lines = raw.map((l) => l.replace(/[\u2212\u2013\u2014]/g, '-').replace(/\s+/g, ' ').trim())
  const text = lines.join('\n')
  // o Ourocard escreve o rótulo "Vencimento" sozinho e a data umas linhas abaixo
  const label = lines.findIndex((l) => /^vencimento$/i.test(l))
  const below = label < 0 ? undefined : lines.slice(label + 1, label + 5).map((l) => l.match(/^\d{2}\/\d{2}\/\d{4}/)?.[0]).find(Boolean)
  const dueText = below ?? text.match(new RegExp(`venc(?:imento|e em)?\\D{0,40}?(\\d{1,2}\\/\\d{2}\\/\\d{4}|\\d{1,2}\\s+(?:de\\s+)?(?:${NAMES})[a-zç]*\\s+(?:de\\s+)?\\d{4})`, 'i'))?.[1]
  const due = (dueText && toDate(dueText, today)) || undefined
  const totalText = text.match(new RegExp(`(?:total (?:desta|da) fatura(?! anterior)|total a pagar)\\D{0,40}?(${MONEY})`, 'i'))?.[1]

  const start = lines.findIndex((l) => LIST_START.test(l))
  let rows = start < 0 ? [] : readEntries(lines.slice(start), due ?? today, true)
  if (!rows.length) rows = readEntries(lines, due ?? today, false)
  const printed = (label: string) => {
    const value = text.match(new RegExp(`^${label} R\\$ ?(${MONEY})`, 'im'))?.[1]
    return value ? amount(value) : undefined
  }
  const spent = printed('despesas do m[êe]s')
  if (spent !== undefined) return { rows, due, spent, total: printed('fatura atual') }
  return { rows, due, total: totalText ? amount(totalText) : undefined }
}
