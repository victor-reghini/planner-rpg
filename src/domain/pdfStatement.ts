// Extrato de conta em PDF. Por enquanto o do Bradesco, que só entrega assim: cada lançamento tem uma
// linha com documento, valor e saldo, e o histórico nela ou nas linhas de cima e de baixo.
import type { Statement, StatementRow } from './statement'

const MONEY = '-?\\d{1,3}(?:\\.\\d{3})*,\\d{2}'
const DATE = '\\d{2}\\/\\d{2}\\/\\d{4}'
const VALUES = new RegExp(`^(?:(${DATE}) )?(?:(.*?) )?(\\d+) (${MONEY}) (${MONEY})$`)
const OPENING = new RegExp(`^(?:(${DATE}) )?SALDO ANTERIOR (${MONEY})$`, 'i')
/** cabeçalhos e rodapés: trazem nome e número da conta, que não interessam */
const NOISE = /^(bradesco\b|data:|nome:|extrato de:|data hist[óo]rico|total\b|extrato inexistente|folha:)/i

const cents = (text: string) => Math.round(Number(text.replace(/\./g, '').replace(',', '.')) * 100)
const iso = (date: string) => date.split('/').reverse().join('-')

export interface PdfStatement extends Statement {
  /** quantos lançamentos não fecham com o saldo impresso; 0 = leitura conferida */
  mismatches: number
}

/** null quando o PDF não é um extrato que o app conheça */
export function parsePdfStatement(raw: string[]): PdfStatement | null {
  const lines = raw.map((l) => l.replace(/\s+/g, ' ').trim()).filter((l) => l && !NOISE.test(l))
  if (!raw.some((l) => /bradesco/i.test(l))) return null

  const isText = (i: number) => lines[i] !== undefined && !VALUES.test(lines[i]!) && !OPENING.test(lines[i]!)
  const used = new Set<number>()
  const rows: StatementRow[] = []
  const seen = new Set<string>()
  let date = ''
  let running: number | null = null
  let mismatches = 0

  lines.forEach((line, i) => {
    const opening = line.match(OPENING)
    if (opening) {
      running = cents(opening[2]!)
      used.add(i)
      return
    }
    const m = line.match(VALUES)
    if (!m) return
    const [, day, inline, document, value, balance] = m
    if (day) date = iso(day)
    if (!date) return
    let history = inline
    if (!history) {
      const around = [i - 1, i + 1].filter((j) => isText(j) && !used.has(j))
      for (const j of around) used.add(j)
      history = around.map((j) => lines[j]).join(' ')
    }
    const amount = cents(value!)
    // os "últimos lançamentos" no fim do arquivo podem repetir os do período
    const key = `${date}|${document}|${amount}|${cents(balance!)}`
    if (seen.has(key)) return
    seen.add(key)
    if (running !== null && running + amount !== cents(balance!)) mismatches++
    running = cents(balance!)
    if (amount)
      rows.push({ date, amount: amount / 100, description: history.replace(/ \d{2}\/\d{2}$/, '').slice(0, 140) || 'Sem descrição', bankId: document })
  })

  if (!rows.length || running === null) return null
  return { rows, kind: 'conta', balance: { value: running / 100, date: rows[rows.length - 1]!.date }, mismatches }
}
