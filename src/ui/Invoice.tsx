import { useState, type ChangeEvent } from 'react'
import { formatDay } from '../domain/dates'
import { addMonths, money } from '../domain/finance'
import { applyInvoice, guessInvoiceMonth, invoiceRows, planInvoice } from '../domain/invoice'
import { descriptionKey } from '../domain/ledger'
import { decodeStatement, parseStatement, type StatementRow } from '../domain/statement'
import type { Card, CardPurchase } from '../domain/types'
import { makeId, type Store } from '../store/useStore'
import { ConfirmButton, Field, Sheet } from './components'

const short = (d: string) => formatDay(d, { day: 'numeric', month: 'short' })
const monthName = (m: string) => formatDay(`${m}-01`, { month: 'long', year: 'numeric' })
const flip = (set: Set<string>, id: string) => new Set(set.has(id) ? [...set].filter((x) => x !== id) : [...set, id])

export function InvoiceImport({ store, card }: { store: Store; card: Card }) {
  const { data, today, update } = store
  const [rows, setRows] = useState<StatementRow[] | null>(null)
  const [month, setMonth] = useState('')
  const [base, setBase] = useState('')
  const [skipped, setSkipped] = useState<Set<string>>(new Set())
  const [kept, setKept] = useState<Set<string>>(new Set())
  const [message, setMessage] = useState('')

  const items = rows ? planInvoice(data, card, rows, month) : []
  const pending = items.filter((i) => i.status !== 'repetido')
  const selected = pending.filter((i) => !skipped.has(i.importId))
  const total = rows ? -rows.reduce((s, r) => s + Math.round(r.amount * 100), 0) / 100 : 0

  const read = async (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.target
    const file = input.files?.[0]
    if (!file) return
    setMessage('')
    setSkipped(new Set())
    setKept(new Set())
    try {
      if (file.size > 3_000_000) throw new Error('Arquivo grande demais. Exporte um período menor.')
      const statement = parseStatement(decodeStatement(await file.arrayBuffer()))
      if (statement.kind === 'conta') throw new Error('Este arquivo é extrato de conta: importe na aba Extrato.')
      const next = invoiceRows(statement.rows)
      if (!next.length) throw new Error('Não encontrei compras no arquivo.')
      const guess = guessInvoiceMonth(card, next, today)
      setRows(next)
      setMonth(guess)
      setBase(guess)
    } catch (error) {
      setRows(null)
      setMessage((error as Error).message)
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
      <p className="meta">Exporte a fatura no app do banco em OFX (de preferência) ou CSV.</p>
      <input type="file" accept=".ofx,.csv,.txt,text/csv,application/x-ofx" onChange={read} aria-label={`Arquivo da fatura do cartão ${card.name}`} />
      {message && <p role="status">{message}</p>}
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
