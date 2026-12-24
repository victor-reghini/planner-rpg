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
  total?: number
}

const MONTHS = ['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ']
const NAMES = MONTHS.join('|')
const DAY = `\\d{2}\\/\\d{2}(?:\\/\\d{4}|\\/\\d{2})?|\\d{2} (?:${NAMES})(?: \\d{4})?`
const MONEY = '\\d{1,3}(?:\\.\\d{3})*,\\d{2}'
// o valor precisa fechar a linha ou vir antes de outra data (faturas em duas colunas)
const ENTRY = new RegExp(`(?:^|\\s)(${DAY})\\s+(.+?)\\s+(-\\s?)?(?:R\\$\\s?)?(-\\s?)?(${MONEY})(\\s?-|\\s?CR)?(?=\\s*$|\\s+(?:${DAY})\\s)`, 'gi')
const UPCOMING = /compras parceladas\s*[-:]?\s*pr[óo]ximas faturas/i

const pad = (n: number) => String(n).padStart(2, '0')

function toDate(text: string, reference: string): string | null {
  const [, d, m, y] = text.toUpperCase().match(/^(\d{1,2})(?:\/|\s+(?:DE\s+)?)(\d{2}|[A-Z]{3})[A-ZÇ]*(?:(?:\/|\s+(?:DE\s+)?)(\d{4}|\d{2}))?$/) ?? []
  if (!d || !m) return null
  const month = /\d/.test(m) ? Number(m) : MONTHS.indexOf(m) + 1
  let year = y ? Number(y.length === 2 ? `20${y}` : y) : Number(reference.slice(0, 4))
  // sem ano na linha: é o último dia com esse nome antes do vencimento
  if (!y && `${year}-${pad(month)}-${pad(Number(d))}` > reference) year--
  const date = new Date(year, month - 1, Number(d), 12)
  return date.getMonth() === month - 1 ? `${year}-${pad(month)}-${pad(Number(d))}` : null
}

const amount = (text: string) => Math.round(Number(text.replace(/\./g, '').replace(',', '.')) * 100) / 100

export function parseInvoiceLines(raw: string[], today: string): PdfInvoice {
  const lines = raw.map((l) => l.replace(/[\u2212\u2013\u2014]/g, '-').replace(/\s+/g, ' ').trim())
  const text = lines.join('\n')
  const dueText = text.match(new RegExp(`venc(?:imento|e em)?\\D{0,40}?(\\d{1,2}\\/\\d{2}\\/\\d{4}|\\d{1,2}\\s+(?:de\\s+)?(?:${NAMES})[a-zç]*\\s+(?:de\\s+)?\\d{4})`, 'i'))?.[1]
  const due = (dueText && toDate(dueText, today)) || undefined
  const totalText = text.match(new RegExp(`(?:total (?:desta|da) fatura(?! anterior)|total a pagar)\\D{0,40}?(${MONEY})`, 'i'))?.[1]

  const rows: StatementRow[] = []
  for (const line of lines) {
    const stop = line.search(UPCOMING)
    for (const m of (stop < 0 ? line : line.slice(0, stop)).matchAll(ENTRY)) {
      const [, day, rest, minus, minus2, value, after] = m
      // o final do cartão antes do nome não faz parte dele
      const description = rest!.replace(/^(?:[•*.·]{2,}\s?\d{4}\s+)/, '').trim().slice(0, 140)
      const date = toDate(day!, due ?? today)
      if (!date || !/[a-zà-ú]{2}/i.test(description) || /^(saldo|total|subtotal|limite|vencimento|fechamento|pagamento m[íi]nimo)\b/i.test(description)) continue
      const credit = Boolean(minus || minus2 || after)
      if (amount(value!)) rows.push({ date, amount: credit ? -amount(value!) : amount(value!), description })
    }
    // o que vem depois são parcelas de faturas futuras, que o app já projeta
    if (stop >= 0) break
  }
  return { rows, due, total: totalText ? amount(totalText) : undefined }
}
