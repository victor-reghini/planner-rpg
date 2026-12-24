import { useState, type ChangeEvent } from 'react'
import { formatDay } from '../domain/dates'
import { addMonths, money } from '../domain/finance'
import { applyInvoice, guessInvoiceMonth, invoiceRows, planInvoice } from '../domain/invoice'
import { descriptionKey } from '../domain/ledger'
import { parseInvoiceLines } from '../domain/pdfInvoice'
import { decodeStatement, parseStatement, type StatementRow } from '../domain/statement'
import { PdfPasswordError, readPdfLines } from './readPdf'
import type { Card, CardPurchase } from '../domain/types'
import { makeId, type Store } from '../store/useStore'
import { ConfirmButton, Field, Sheet } from './components'

const short = (d: string) => formatDay(d, { day: 'numeric', month: 'short' })
const monthName = (m: string) => formatDay(`${m}-01`, { month: 'long', year: 'numeric' })
const flip = (set: Set<string>, id: string) => new Set(set.has(id) ? [...set].filter((x) => x !== id) : [...set, id])

/** vale enquanto o app estiver aberto, para não repetir a cada fatura; nunca é gravada */
let lastPassword = ''

export function InvoiceImport({ store, card }: { store: Store; card: Card }) {
  const { data, today, update } = store
  const [rows, setRows] = useState<StatementRow[] | null>(null)
  const [month, setMonth] = useState('')
  const [base, setBase] = useState('')
  const [skipped, setSkipped] = useState<Set<string>>(new Set())
  const [kept, setKept] = useState<Set<string>>(new Set())
  const [message, setMessage] = useState('')
  const [locked, setLocked] = useState<ArrayBuffer | null>(null)
  const [printed, setPrinted] = useState<{ total?: number; spent?: number }>({})

  const items = rows ? planInvoice(data, card, rows, month) : []
  const pending = items.filter((i) => i.status !== 'repetido')
  const selected = pending.filter((i) => !skipped.has(i.importId))
  const total = rows ? -rows.reduce((s, r) => s + Math.round(r.amount * 100), 0) / 100 : 0

  /** só as compras, sem descontar estornos */
  const bought = rows ? -rows.reduce((s, r) => s + Math.min(0, Math.round(r.amount * 100)), 0) / 100 : 0

  const preview = (found: StatementRow[], due?: string, totals: { total?: number; spent?: number } = {}, sign?: 1) => {
    const next = invoiceRows(found, sign)
    if (!next.length) throw new Error(totals.spent === 0 ? 'Esta fatura não tem compras, só pagamentos.' : 'Não encontrei compras no arquivo.')
    const guess = due?.slice(0, 7) ?? guessInvoiceMonth(card, next, today)
    setRows(next)
    setPrinted(totals)
    setMonth(guess)
    setBase(guess)
  }

  const fail = (error: unknown) => {
    setRows(null)
    setMessage((error as Error).message)
  }

  const openPdf = async (bytes: ArrayBuffer, password: string) => {
    setMessage('Abrindo o PDF…')
    try {
      const invoice = parseInvoiceLines(await readPdfLines(bytes, password || undefined), today)
      if (password) lastPassword = password
      setLocked(null)
      if (!invoice.rows.length) throw new Error('Não reconheci compras neste PDF. Se o banco oferecer OFX ou CSV, use um deles.')
      setMessage('')
      preview(invoice.rows, invoice.due, invoice, 1)
    } catch (error) {
      if (!(error instanceof PdfPasswordError)) return fail(error)
      setLocked(bytes)
      // a senha lembrada de outra fatura pode não servir: só reclama da que a pessoa digitou agora
      setMessage(error.wrong && password !== lastPassword ? error.message : '')
    }
  }

  const read = async (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.target
    const file = input.files?.[0]
    if (!file) return
    setMessage('')
    setRows(null)
    setLocked(null)
    setSkipped(new Set())
    setKept(new Set())
    try {
      if (file.size > 8_000_000) throw new Error('Arquivo grande demais. Exporte um período menor.')
      const bytes = await file.arrayBuffer()
      if (/\.pdf$/i.test(file.name) || file.type === 'application/pdf') await openPdf(bytes, lastPassword)
      else {
        const statement = parseStatement(decodeStatement(bytes))
        if (statement.kind === 'conta') throw new Error('Este arquivo é extrato de conta: importe na aba Extrato.')
        preview(statement.rows)
      }
    } catch (error) {
      fail(error)
    }
    input.value = ''
  }

  const confirm = () => {
    const final = selected.map((i) => (kept.has(i.importId) ? { ...i, settles: undefined } : i))
    update((d) => applyInvoice(d, card, month, final, makeId))
    setMessage(`${selected.length} ${selected.length === 1 ? 'compra importada' : 'compras importadas'} na fatura de ${monthName(month)}.`)
    setRows(null)
  }

  return (
    <details>
      <summary>Importar fatura</summary>
      <p className="meta">Aceita OFX ou CSV (mais precisos) e o PDF da fatura, com ou sem senha.</p>
      <input type="file" accept=".ofx,.csv,.txt,.pdf,text/csv,application/x-ofx,application/pdf" onChange={read} aria-label={`Arquivo da fatura do cartão ${card.name}`} />
      {message && <p role="status">{message}</p>}
      {locked && (
        <form
          className="panel"
          onSubmit={(e) => {
            e.preventDefault()
            void openPdf(locked, String(new FormData(e.currentTarget).get('pdf-password')).trim())
          }}
        >
          <Field label="Senha do PDF" htmlFor={`password-${card.id}`}>
            <input id={`password-${card.id}`} name="pdf-password" type="password" inputMode="numeric" autoComplete="off" required autoFocus />
          </Field>
          <p className="meta">Costuma ser o começo do CPF do titular, de 3 a 6 dígitos. Ela não é salva nem enviada.</p>
          <div className="row">
            <button className="btn" type="submit">Abrir PDF</button>
            <button className="btn ghost" type="button" onClick={() => { setLocked(null); setMessage('') }}>Cancelar</button>
          </div>
        </form>
      )}
      {rows && (
        <div className="panel">
          <Field label="Esta é a fatura que vence em" htmlFor={`invoice-${card.id}`}>
            <select id={`invoice-${card.id}`} value={month} onChange={(e) => setMonth(e.target.value)}>
              {[-3, -2, -1, 0, 1, 2].map((n) => addMonths(base, n)).map((m) => <option key={m} value={m}>{monthName(m)}</option>)}
            </select>
          </Field>
          <p>
            Total no arquivo: <strong>{money(total)}</strong>. {pending.filter((i) => i.status === 'novo').length} novas
            {pending.some((i) => i.status === 'ja-lancado') && `, ${pending.filter((i) => i.status === 'ja-lancado').length} já lançadas por você`}
            {items.length > pending.length && `, ${items.length - pending.length} já conhecidas`}.
          </p>
          {printed.spent !== undefined ? (
            Math.abs(printed.spent - bought) < 0.005 ? (
              <p className="meta">
                ✓ As compras conferem com as despesas do mês impressas na fatura.
                {printed.total !== undefined && printed.total < total - 0.005 && ` Falta pagar ${money(printed.total)}: o resto já foi antecipado.`}
              </p>
            ) : (
              <p className="warn-text">⚠ A fatura imprime {money(printed.spent)} em despesas e li {money(bought)}. Confira os itens.</p>
            )
          ) : (
            printed.total !== undefined &&
            (Math.abs(printed.total - total) < 0.005 ? (
              <p className="meta">✓ Confere com o total impresso na fatura.</p>
            ) : (
              <p className="warn-text">⚠ A fatura imprime {money(printed.total)}. Confira os itens: pode haver saldo anterior, encargos ou linhas que não reconheci.</p>
            ))
          )}
          <ul className="list">
            {pending.map((i) => (
              <li key={i.importId}>
                <div>
                  <label className="pick">
                    <input type="checkbox" checked={!skipped.has(i.importId)} onChange={() => setSkipped(flip(skipped, i.importId))} />
                    <span>
                      {i.name || 'sem descrição'}
                      <span className="meta">
                        {short(i.row.date)} · {i.category}
                        {i.of > 1 && ` · parcela ${i.part}/${i.of}`}
                        {i.row.amount > 0 && ' · estorno'}
                        {i.status === 'ja-lancado' && ' · só confirma o que você lançou'}
                      </span>
                    </span>
                    <span className="num">{money(-i.row.amount)}</span>
                  </label>
                  {i.settles && !skipped.has(i.importId) && (
                    <label className="inline meta">
                      <input type="checkbox" checked={!kept.has(i.importId)} onChange={() => setKept(flip(kept, i.importId))} />
                      É a assinatura “{i.settles.name}” (marcar como paga)
                    </label>
                  )}
                </div>
              </li>
            ))}
          </ul>
          <div className="row">
            <button className="btn" onClick={confirm} disabled={!selected.length}>Importar {selected.length}</button>
            <button className="btn ghost" onClick={() => setRows(null)}>Cancelar</button>
          </div>
        </div>
      )}
    </details>
  )
}

export function EditPurchase({ store, purchase, onClose }: { store: Store; purchase: CardPurchase; onClose: () => void }) {
  const { data, update } = store
  const categories = [...new Set([...data.transactions, ...data.cardPurchases].map((t) => t.category))].sort()

  return (
    <Sheet
      title="Editar compra"
      onClose={onClose}
      onSubmit={(f) => {
        const category = String(f.get('category')).trim().toLowerCase() || 'outros'
        const description = String(f.get('description')).trim()
        const same = f.get('same') ? descriptionKey(purchase.description) : ''
        update((d) => ({
          ...d,
          cardPurchases: d.cardPurchases.map((p) =>
            p.id === purchase.id ? { ...p, category, description } : same && descriptionKey(p.description) === same ? { ...p, category } : p,
          ),
        }))
      }}
    >
      <Field label="Categoria" htmlFor="category"><input id="category" name="category" list="card-categories" defaultValue={purchase.category} /></Field>
      <datalist id="card-categories">{categories.map((c) => <option key={c} value={c} />)}</datalist>
      <Field label="Descrição" htmlFor="description"><input id="description" name="description" defaultValue={purchase.description} /></Field>
      {descriptionKey(purchase.description) && <label className="inline"><input type="checkbox" name="same" defaultChecked /> Usar a categoria nas outras com a mesma descrição</label>}
      <ConfirmButton confirm={purchase.installments > 1 ? 'Excluir todas as parcelas?' : 'Excluir?'} onConfirm={() => { update((d) => ({ ...d, cardPurchases: d.cardPurchases.filter((p) => p.id !== purchase.id) })); onClose() }}>
        Excluir compra
      </ConfirmButton>
    </Sheet>
  )
}
