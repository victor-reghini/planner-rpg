import { useState, type ChangeEvent } from 'react'
import { formatDay } from '../domain/dates'
import { addMonths, money } from '../domain/finance'
import { accountBalance, applyImport, descriptionKey, planImport, setBalance } from '../domain/ledger'
import { parsePdfStatement } from '../domain/pdfStatement'
import { decodeStatement, parseStatement, type Statement } from '../domain/statement'
import type { Account, Transaction } from '../domain/types'
import { makeId, type Store } from '../store/useStore'
import { ConfirmButton, Field, Sheet } from './components'
import { isPdf, usePdf } from './usePdf'

const short = (d: string) => formatDay(d, { day: 'numeric', month: 'short' })
const monthName = (m: string) => formatDay(`${m}-01`, { month: 'long', year: 'numeric' })
const NEW = 'nova'

function Accounts({ store }: { store: Store }) {
  const { data, today, update } = store
  const [form, setForm] = useState<Account | 'nova' | null>(null)
  const balances = data.accounts.map((a) => accountBalance(data, a))
  const total = balances.reduce<number>((s, b) => s + (b ?? 0), 0)

  const remove = (id: string) =>
    update((d) => ({ ...d, accounts: d.accounts.filter((a) => a.id !== id), transactions: d.transactions.map((t) => (t.accountId === id ? { ...t, accountId: undefined } : t)) }))

  return (
    <section className="panel">
      <h2>Contas bancárias</h2>
      {data.accounts.length === 0 && <p className="meta">Cadastre uma conta, ou importe um extrato, para acompanhar o saldo.</p>}
      {data.accounts.map((a, i) => (
        <div key={a.id} className="account">
          <span>
            {a.name}
            <span className="meta">{balances[i] === null ? 'sem saldo informado' : `saldo informado em ${short(a.anchor!.date)}`}</span>
          </span>
          <strong className="num">{balances[i] === null ? '—' : money(balances[i]!)}</strong>
          <button className="btn ghost" onClick={() => setForm(a)}>Ajustar</button>
        </div>
      ))}
      {data.accounts.length > 1 && <div className="between"><span>Total</span><strong className="num">{money(total)}</strong></div>}
      <button className="btn ghost" onClick={() => setForm(NEW)}>Nova conta bancária</button>

      {form && (
        <Sheet
          title={form === NEW ? 'Nova conta bancária' : `Ajustar ${form.name}`}
          onClose={() => setForm(null)}
          onSubmit={(f) => {
            const id = form === NEW ? makeId() : form.id
            const name = String(f.get('name')).trim()
            const value = String(f.get('balance'))
            update((d) => {
              const next = form === NEW ? { ...d, accounts: [...d.accounts, { id, name }] } : { ...d, accounts: d.accounts.map((a) => (a.id === id ? { ...a, name } : a)) }
              return value === '' ? next : setBalance(next, id, Number(value), today)
            })
          }}
        >
          <Field label="Apelido" htmlFor="name"><input id="name" name="name" required defaultValue={form === NEW ? '' : form.name} /></Field>
          <p className="meta">Não informe agência, número da conta nem senha.</p>
          <Field label="Saldo hoje (R$)" htmlFor="balance"><input id="balance" name="balance" type="number" step={0.01} inputMode="decimal" placeholder="deixe vazio para não mudar" /></Field>
          {form !== NEW && <ConfirmButton confirm="Excluir a conta? Os lançamentos ficam." onConfirm={() => { remove(form.id); setForm(null) }}>Excluir conta</ConfirmButton>}
        </Sheet>
      )}
    </section>
  )
}

function Import({ store }: { store: Store }) {
  const { data, update } = store
  const [chosen, setChosen] = useState('')
  const [name, setName] = useState('')
  const [statement, setStatement] = useState<Statement | null>(null)
  const [skipped, setSkipped] = useState<Set<string>>(new Set())
  const [kept, setKept] = useState<Set<string>>(new Set())
  const [message, setMessage] = useState('')

  const accountId = data.accounts.some((a) => a.id === chosen) ? chosen : (data.accounts[0]?.id ?? NEW)
  const target = chosen === NEW ? NEW : accountId
  const items = statement ? planImport(data, target, statement.rows) : []
  const pending = items.filter((i) => i.status !== 'repetido')
  const selected = pending.filter((i) => !skipped.has(i.importId))
  const repeated = items.length - pending.length
  const flip = (set: Set<string>, id: string) => new Set(set.has(id) ? [...set].filter((x) => x !== id) : [...set, id])

  const fail = (error: unknown) => {
    setStatement(null)
    setMessage((error as Error).message)
  }

  const pdf = usePdf(
    (lines) => {
      const found = parsePdfStatement(lines)
      if (found) setStatement(found)
      else fail(new Error('Não reconheci este extrato. Em PDF, por enquanto, só o do Bradesco; nos outros bancos, use OFX ou CSV.'))
    },
    fail,
    setMessage,
  )

  const read = async (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.target
    const file = input.files?.[0]
    if (!file) return
    setMessage('')
    setStatement(null)
    pdf.close()
    setSkipped(new Set())
    setKept(new Set())
    try {
      if (file.size > 3_000_000) throw new Error('Arquivo grande demais. Exporte um período menor.')
      const bytes = await file.arrayBuffer()
      if (isPdf(file)) await pdf.open(bytes)
      else {
        const found = parseStatement(decodeStatement(bytes))
        if (found.kind === 'cartao') throw new Error('Este arquivo é de fatura de cartão: importe na aba Cartão.')
        setStatement(found)
      }
    } catch (error) {
      fail(error)
    }
    input.value = ''
  }

  const confirm = () => {
    if (!statement) return
    const id = target === NEW ? makeId() : target
    // "não dar baixa" importa o lançamento sem marcar a conta como paga
    const final = selected.map((i) => (kept.has(i.importId) ? { ...i, settles: undefined } : i))
    update((d) => {
      const base = target === NEW ? { ...d, accounts: [...d.accounts, { id, name: name.trim() || 'Conta principal' }] } : d
      return applyImport(base, id, final, statement.balance, makeId)
    })
    setMessage(`${selected.length} ${selected.length === 1 ? 'lançamento importado' : 'lançamentos importados'}.`)
    setStatement(null)
    setChosen(id)
    setName('')
  }

  return (
    <section className="panel">
      <h2>Importar extrato</h2>
      <p className="muted">No app ou site do banco, exporte o extrato da conta em OFX (de preferência) ou CSV. O PDF do Bradesco também funciona. O arquivo é lido aqui no aparelho.</p>
      <div className="grid-2">
        <Field label="Conta" htmlFor="account">
          <select id="account" value={target} onChange={(e) => setChosen(e.target.value)}>
            {data.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            <option value={NEW}>Nova conta…</option>
          </select>
        </Field>
        {target === NEW && <Field label="Apelido" htmlFor="account-name"><input id="account-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Conta principal" /></Field>}
      </div>
      <input type="file" accept=".ofx,.csv,.txt,.pdf,text/csv,application/x-ofx,application/pdf" onChange={read} aria-label="Arquivo do extrato" />
      {message && <p role="status">{message}</p>}
      {pdf.form}

      {statement && (
        <>
          {statement.mismatches !== undefined &&
            (statement.mismatches === 0 ? (
              <p className="meta">✓ Os saldos conferem com o extrato.</p>
            ) : (
              <p className="warn-text">⚠ {statement.mismatches} lançamentos não fecham com o saldo impresso. Confira antes de importar.</p>
            ))}
          <p>
            <strong>{pending.filter((i) => i.status === 'novo').length} novos</strong>
            {pending.some((i) => i.status === 'ja-lancado') && `, ${pending.filter((i) => i.status === 'ja-lancado').length} já lançados por você`}
            {repeated > 0 && `, ${repeated} já importados antes`}.
          </p>
          {statement.balance && <span className="meta">Saldo no banco em {short(statement.balance.date)}: {money(statement.balance.value)}</span>}
          <ul className="list">
            {pending.map((i) => (
              <li key={i.importId}>
                <div>
                  <label className="pick">
                    <input type="checkbox" checked={!skipped.has(i.importId)} onChange={() => setSkipped(flip(skipped, i.importId))} />
                    <span>
                      {i.row.description || 'sem descrição'}
                      <span className="meta">{short(i.row.date)} · {i.category}{i.status === 'ja-lancado' ? ' · só confirma o que você lançou' : ''}</span>
                    </span>
                    <span className="num">{money(i.row.amount)}</span>
                  </label>
                  {i.settles && !skipped.has(i.importId) && (
                    <label className="inline meta">
                      <input type="checkbox" checked={!kept.has(i.importId)} onChange={() => setKept(flip(kept, i.importId))} />
                      Marcar “{i.settles.name}” como paga
                    </label>
                  )}
                </div>
              </li>
            ))}
          </ul>
          <div className="row">
            <button className="btn" onClick={confirm} disabled={!selected.length && !statement.balance}>
              {selected.length ? `Importar ${selected.length}` : 'Atualizar saldo'}
            </button>
            <button className="btn ghost" onClick={() => setStatement(null)}>Cancelar</button>
          </div>
        </>
      )}
    </section>
  )
}

export function Ledger({ store }: { store: Store }) {
  const { data, today, update } = store
  const [month, setMonth] = useState(today.slice(0, 7))
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<Transaction | null>(null)
  const list = data.transactions.filter((t) => t.date.startsWith(month)).sort((a, b) => b.date.localeCompare(a.date))
  // um mês vazio não pode parecer que o histórico sumiu
  const latest = data.transactions.reduce((max, t) => (t.date.slice(0, 7) > max ? t.date.slice(0, 7) : max), '')
  const categories = [...new Set(data.transactions.map((t) => t.category))].sort()
  const accountName = (id?: string) => data.accounts.find((a) => a.id === id)?.name

  const remove = (id: string) =>
    update((d) => ({ ...d, transactions: d.transactions.filter((x) => x.id !== id), payments: d.payments.filter((p) => p.txId !== id) }))

  return (
    <>
      <Accounts store={store} />
      <Import store={store} />

      <button className="btn" onClick={() => setAdding(true)}>Novo lançamento</button>
      <div className="between">
        <button className="btn ghost" aria-label="Mês anterior" onClick={() => setMonth(addMonths(month, -1))}>‹</button>
        <strong>{monthName(month)}</strong>
        <button className="btn ghost" aria-label="Próximo mês" onClick={() => setMonth(addMonths(month, 1))}>›</button>
      </div>
      {list.length === 0 && <p className="empty">Nenhum lançamento neste mês.</p>}
      {list.length === 0 && latest && (
        <button className="btn ghost" onClick={() => setMonth(latest)}>Ver {monthName(latest)}, o último mês com lançamentos</button>
      )}
      <ul className="list">
        {list.map((t) => (
          <li key={t.id}>
            <div>
              <strong>{t.description || t.category}</strong>
              <div className="meta">{short(t.date)} · {t.category}{accountName(t.accountId) ? ` · ${accountName(t.accountId)}` : ''}</div>
            </div>
            <span className="num">{money(t.amount)}</span>
            <button className="btn ghost" onClick={() => setEditing(t)}>Editar</button>
          </li>
        ))}
      </ul>

      <datalist id="tx-categories">{categories.map((c) => <option key={c} value={c} />)}</datalist>

      {editing && (
        <Sheet
          title="Editar lançamento"
          onClose={() => setEditing(null)}
          onSubmit={(f) => {
            const category = String(f.get('category')).trim().toLowerCase() || 'outros'
            const description = String(f.get('description')).trim()
            const same = f.get('same') ? descriptionKey(editing.description) : ''
            update((d) => ({
              ...d,
              transactions: d.transactions.map((t) =>
                t.id === editing.id ? { ...t, category, description } : same && descriptionKey(t.description) === same ? { ...t, category } : t,
              ),
            }))
          }}
        >
          <p className="meta">{short(editing.date)} · {money(editing.amount)}</p>
          <Field label="Categoria" htmlFor="category"><input id="category" name="category" list="tx-categories" defaultValue={editing.category} /></Field>
          <Field label="Descrição" htmlFor="description"><input id="description" name="description" defaultValue={editing.description} /></Field>
          {descriptionKey(editing.description) && <label className="inline"><input type="checkbox" name="same" defaultChecked /> Usar a categoria nas outras com a mesma descrição</label>}
          <p className="meta">A categoria “transferência” não conta como gasto nem como renda.</p>
          <ConfirmButton confirm="Excluir?" onConfirm={() => { remove(editing.id); setEditing(null) }}>Excluir lançamento</ConfirmButton>
        </Sheet>
      )}

      {adding && (
        <Sheet
          title="Novo lançamento"
          onClose={() => setAdding(false)}
          onSubmit={(f) => {
            const value = Math.abs(Number(f.get('amount')))
            update((d) => ({
              ...d,
              transactions: [...d.transactions, {
                id: makeId(), date: String(f.get('date')), amount: f.get('type') === 'entrada' ? value : -value,
                category: String(f.get('category')).trim().toLowerCase() || 'outros', description: String(f.get('description')).trim(),
                accountId: String(f.get('account') ?? '') || undefined,
              }],
            }))
          }}
        >
          <div className="grid-2">
            <Field label="Tipo" htmlFor="type"><select id="type" name="type" defaultValue="saida"><option value="saida">Despesa</option><option value="entrada">Entrada</option></select></Field>
            <Field label="Valor (R$)" htmlFor="amount"><input id="amount" name="amount" type="number" min={0.01} step={0.01} required inputMode="decimal" autoFocus /></Field>
            <Field label="Data" htmlFor="date"><input id="date" name="date" type="date" required defaultValue={today} /></Field>
            <Field label="Categoria" htmlFor="category"><input id="category" name="category" placeholder="mercado" list="tx-categories" /></Field>
            {data.accounts.length > 0 && (
              <Field label="Conta" htmlFor="account">
                <select id="account" name="account" defaultValue={data.accounts[0]!.id}>
                  {data.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                  <option value="">Dinheiro / outra</option>
                </select>
              </Field>
            )}
          </div>
          <Field label="Descrição" htmlFor="description"><input id="description" name="description" /></Field>
        </Sheet>
      )}
    </>
  )
}
