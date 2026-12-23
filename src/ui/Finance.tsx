import { useState } from 'react'
import { addDays, diffDays, formatDay } from '../domain/dates'
import { addMonths, canBuy, commitments, firstInvoiceMonth, invoiceItems, money, monthSummary, debtBalance, monthsToPayOff, perDay, subscriptionsPerMonth, togglePaid, type Commitment } from '../domain/finance'
import type { Question } from '../domain/finance'
import type { Settings } from '../domain/types'
import { makeId, type Store } from '../store/useStore'
import { ConfirmButton, Field, Meter, PageHead, Segmented, Sheet } from './components'

type View = 'resumo' | 'posso' | 'contas' | 'cartao' | 'dividas' | 'extrato'

const short = (d: string) => formatDay(d, { day: 'numeric', month: 'short' })
const monthName = (m: string) => formatDay(`${m}-01`, { month: 'long', year: 'numeric' })

export function Finance({ store }: { store: Store }) {
  const [view, setView] = useState<View>('resumo')
  return (
    <>
      <PageHead title="Finanças" />
      <Segmented value={view} onChange={setView} options={[['resumo', 'Resumo'], ['posso', 'Posso comprar?'], ['contas', 'Contas'], ['cartao', 'Cartão'], ['dividas', 'Dívidas'], ['extrato', 'Extrato']]} />
      {view === 'resumo' && <Summary store={store} />}
      {view === 'posso' && <CanBuy store={store} />}
      {view === 'contas' && <Bills store={store} />}
      {view === 'cartao' && <Cards store={store} />}
      {view === 'dividas' && <Debts store={store} />}
      {view === 'extrato' && <Ledger store={store} />}
    </>
  )
}

function Commit({ store, item }: { store: Store; item: Commitment }) {
  const { today, update } = store
  const left = diffDays(today, item.due)
  const status = item.paid ? '✓ Pago' : left < 0 ? `⚠ Vencido há ${-left} ${left === -1 ? 'dia' : 'dias'}` : left === 0 ? '⚠ Vence hoje' : `Vence ${short(item.due)}`
  return (
    <li>
      <div>
        <strong>{item.name}</strong>
        <div className={`meta ${!item.paid && left <= 0 ? 'warn-text' : ''}`}>{status} · {item.kind}</div>
      </div>
      <span className="num">{money(item.amount)}</span>
      <button className="btn ghost" aria-pressed={item.paid} onClick={() => update((d) => togglePaid(d, item, today, makeId()))}>
        {item.paid ? 'Desfazer' : 'Pagar'}
      </button>
    </li>
  )
}

function Summary({ store }: { store: Store }) {
  const { data, today, update } = store
  const month = today.slice(0, 7)
  const s = monthSummary(data, month)
  const set = (key: keyof Settings, value: number) => update((d) => ({ ...d, settings: { ...d.settings, [key]: value } }))
  const categories = [...new Set([...Object.keys(data.categoryBudgets), ...Object.keys(s.byCategory)])].sort((a, b) => (s.byCategory[b] ?? 0) - (s.byCategory[a] ?? 0))
  const [editing, setEditing] = useState(false)
  const upcoming = [month, addMonths(month, 1)].flatMap((m) => commitments(data, m)).filter((c) => !c.paid && c.due <= addDays(today, 10))

  return (
    <>
      <section className="panel">
        <h2>Livre em {formatDay(today, { month: 'long' })}</h2>
        <strong className={`big ${s.free < 0 ? 'warn-text' : ''}`}>{money(s.free)}</strong>
        {s.income > 0 && (
          <p className="per-day">
            {s.free > 0 ? <>Você pode gastar <strong>{money(perDay(s.free, today).value)} por dia</strong> nos próximos {perDay(s.free, today).days} dias.</> : 'O mês já passou do que entra. Segure os gastos.'}
          </p>
        )}
        <div className="between"><span>Renda</span><span className="num">{money(s.income)}</span></div>
        <div className="between"><span>Já gasto</span><span className="num">− {money(s.spent)}</span></div>
        <div className="between"><span>A pagar (contas, assinaturas, faturas)</span><span className="num">− {money(s.pending)}</span></div>
        <div className="between"><span>Separado para guardar</span><span className="num">− {money(s.savings)}</span></div>
        <div className="grid-2">
          <Field label="Renda mensal" htmlFor="income"><input id="income" type="number" min={0} value={data.settings.monthlyIncome || ''} onChange={(e) => set('monthlyIncome', Number(e.target.value))} /></Field>
          <Field label="Guardar por mês" htmlFor="savings"><input id="savings" type="number" min={0} value={data.settings.monthlySavings || ''} onChange={(e) => set('monthlySavings', Number(e.target.value))} /></Field>
          <Field label="Reserva acumulada" htmlFor="reserve"><input id="reserve" type="number" min={0} value={data.settings.emergencyReserve || ''} onChange={(e) => set('emergencyReserve', Number(e.target.value))} /></Field>
        </div>
      </section>

      <h2>Próximos vencimentos</h2>
      {upcoming.length === 0 ? <p className="meta">Nada vencendo nos próximos 10 dias.</p> : <ul className="list">{upcoming.map((c) => <Commit key={c.key} store={store} item={c} />)}</ul>}

      <section className="panel">
        <div className="title-row">
          <h2>Por categoria</h2>
          <button className="btn ghost" onClick={() => setEditing(true)}>Definir orçamento</button>
        </div>
        {categories.length === 0 && <p className="meta">Sem gastos neste mês.</p>}
        {categories.map((name) => {
          const value = s.byCategory[name] ?? 0
          const limit = data.categoryBudgets[name]
          const max = limit ?? Math.max(1, ...Object.values(s.byCategory))
          return (
            <div key={name} className="category">
              <span>{name}</span>
              <Meter value={value} max={max} color={limit && value > limit ? 'var(--danger)' : 'var(--area-3)'} label={name} />
              <span className="num">{money(value)}{limit ? <span className="meta">de {money(limit)}{value > limit ? ' ⚠' : ''}</span> : null}</span>
            </div>
          )
        })}
      </section>

      {editing && (
        <Sheet
          title="Orçamento por categoria"
          onClose={() => setEditing(false)}
          onSubmit={(f) => {
            const name = String(f.get('category')).trim().toLowerCase()
            const value = Number(f.get('value'))
            update((d) => {
              const next = { ...d.categoryBudgets }
              if (value > 0) next[name] = value
              else delete next[name]
              return { ...d, categoryBudgets: next }
            })
          }}
        >
          <Field label="Categoria" htmlFor="category"><input id="category" name="category" required list="categories" /></Field>
          <datalist id="categories">{categories.map((c) => <option key={c} value={c} />)}</datalist>
          <Field label="Limite mensal (0 remove)" htmlFor="value"><input id="value" name="value" type="number" min={0} required /></Field>
        </Sheet>
      )}
    </>
  )
}

const VERDICT = { liberado: '✓ Liberado', esperar: '◔ Melhor esperar', nao: '✕ Não recomendado' } as const
const NECESSITY = ['Supérfluo', 'Seria bom', 'Útil', 'Importante', 'Essencial']

function CanBuy({ store }: { store: Store }) {
  const { data, today, update } = store
  const [title, setTitle] = useState('')
  const [q, setQ] = useState<Question | null>(null)
  const result = q && canBuy(data, q, today)

  const ask = (f: FormData) => {
    setTitle(String(f.get('title')).trim())
    setQ({ price: Number(f.get('price')), installments: Number(f.get('installments')), necessity: Number(f.get('necessity')), category: String(f.get('category')).trim().toLowerCase() || 'outros' })
  }

  const card = data.cards[0]
  const needsCard = (question: Question) => question.installments > 1 && !card
  const buy = (question: Question, name: string) => {
    update((d) =>
      question.installments > 1 && card
        ? { ...d, cardPurchases: [...d.cardPurchases, { id: makeId(), cardId: card.id, date: today, amount: question.price, installments: question.installments, description: name, category: question.category }] }
        : { ...d, transactions: [...d.transactions, { id: makeId(), date: today, amount: -question.price, category: question.category, description: name }] },
    )
    setQ(null)
  }

  return (
    <>
      <form className="panel" onSubmit={(e) => { e.preventDefault(); ask(new FormData(e.currentTarget)) }} onChange={() => setQ(null)}>
        <Field label="O que você quer comprar?" htmlFor="title"><input id="title" name="title" required /></Field>
        <div className="grid-2">
          <Field label="Preço (R$)" htmlFor="price"><input id="price" name="price" type="number" min={0.01} step="any" required inputMode="decimal" /></Field>
          <Field label="Parcelas" htmlFor="installments"><input id="installments" name="installments" type="number" min={1} max={36} required defaultValue={1} /></Field>
          <Field label="Quanto precisa" htmlFor="necessity">
            <select id="necessity" name="necessity" defaultValue={3}>{NECESSITY.map((n, i) => <option key={n} value={i + 1}>{n}</option>)}</select>
          </Field>
          <Field label="Categoria" htmlFor="category"><input id="category" name="category" placeholder="lazer" /></Field>
        </div>
        <button className="btn" type="submit">Avaliar compra</button>
      </form>

      {q && !result && <p className="banner warn">Informe sua renda mensal em Resumo para avaliar.</p>}
      {q && result && (
        <section className={`panel verdict ${result.verdict}`} role="status">
          <h2>{VERDICT[result.verdict]}</h2>
          <ul>{result.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
          <span className="meta">
            <span>{q.installments > 1 ? `${q.installments}× de ${money(result.perMonth)}` : money(q.price)}</span>
            <span>Sobraria {money(result.freeAfter)} no mês</span>
            <span>Equivale a {Math.round(result.workHours)} h de trabalho</span>
          </span>
          {needsCard(q) && <span className="meta">Para lançar parcelas, cadastre um cartão na aba Cartão.</span>}
          <div className="row">
            <button className="btn" disabled={needsCard(q)} onClick={() => buy(q, title)}>{result.verdict === 'liberado' ? 'Comprei' : 'Comprei mesmo assim'}</button>
            <button className="btn ghost" onClick={() => { update((d) => ({ ...d, wishes: [...d.wishes, { id: makeId(), title, createdAt: today, ...q }] })); setQ(null) }}>Guardar na lista de desejos</button>
          </div>
        </section>
      )}

      {data.wishes.length > 0 && <h2>Lista de desejos</h2>}
      <ul className="list">
        {data.wishes.map((w) => {
          const now = canBuy(data, w, today)
          const age = diffDays(w.createdAt, today)
          return (
            <li key={w.id}>
              <div>
                <strong>{w.title}</strong>
                <div className="meta">{money(w.price)} · há {age} {age === 1 ? 'dia' : 'dias'}{now && ` · hoje: ${VERDICT[now.verdict]}`}</div>
              </div>
              <button className="btn ghost" disabled={needsCard(w)} onClick={() => { buy(w, w.title); update((d) => ({ ...d, wishes: d.wishes.filter((x) => x.id !== w.id) })) }}>Comprei</button>
              <ConfirmButton confirm="Desistir?" onConfirm={() => update((d) => ({ ...d, wishes: d.wishes.filter((x) => x.id !== w.id) }))}>Desistir</ConfirmButton>
            </li>
          )
        })}
      </ul>
      <p className="meta">A avaliação usa regras fixas sobre o que você registrou. É um apoio, a decisão é sua.</p>
    </>
  )
}

function Bills({ store }: { store: Store }) {
  const { data, today, update } = store
  const [month, setMonth] = useState(today.slice(0, 7))
  const [adding, setAdding] = useState<'conta' | 'assinatura' | null>(null)
  const items = commitments(data, month)

  return (
    <>
      <div className="between">
        <button className="btn ghost" aria-label="Mês anterior" onClick={() => setMonth(addMonths(month, -1))}>‹</button>
        <strong>{monthName(month)}</strong>
        <button className="btn ghost" aria-label="Próximo mês" onClick={() => setMonth(addMonths(month, 1))}>›</button>
      </div>
      {items.length === 0 ? <p className="empty">Nenhuma conta neste mês.</p> : <ul className="list">{items.map((c) => <Commit key={c.key} store={store} item={c} />)}</ul>}

      <section className="panel">
        <h2>Assinaturas</h2>
        <span className="meta">{money(subscriptionsPerMonth(data))} por mês, {money(subscriptionsPerMonth(data) * 12)} por ano</span>
        {data.subscriptions.map((s) => (
          <div key={s.id} className="between">
            <span>{s.name}<span className="meta">{money(s.amount)} {s.cycle === 'anual' ? `por ano, mês ${s.month}` : 'por mês'}, dia {s.day}{s.active ? '' : ' · pausada'}</span></span>
            <span className="row">
              <button className="btn ghost" onClick={() => update((d) => ({ ...d, subscriptions: d.subscriptions.map((x) => (x.id === s.id ? { ...x, active: !x.active } : x)) }))}>{s.active ? 'Pausar' : 'Reativar'}</button>
              <ConfirmButton confirm="Excluir?" onConfirm={() => update((d) => ({ ...d, subscriptions: d.subscriptions.filter((x) => x.id !== s.id) }))}>Excluir</ConfirmButton>
            </span>
          </div>
        ))}
        <button className="btn ghost" onClick={() => setAdding('assinatura')}>Nova assinatura</button>
      </section>

      <section className="panel">
        <h2>Contas fixas</h2>
        {data.bills.map((b) => (
          <div key={b.id} className="between">
            <span>{b.name}<span className="meta">{money(b.amount)}, dia {b.day}{b.only ? `, só em ${monthName(b.only)}` : ''}</span></span>
            <ConfirmButton confirm="Excluir?" onConfirm={() => update((d) => ({ ...d, bills: d.bills.filter((x) => x.id !== b.id) }))}>Excluir</ConfirmButton>
          </div>
        ))}
        <button className="btn ghost" onClick={() => setAdding('conta')}>Nova conta</button>
      </section>

      {adding && (
        <Sheet
          title={adding === 'conta' ? 'Nova conta' : 'Nova assinatura'}
          onClose={() => setAdding(null)}
          onSubmit={(f) => {
            const base = {
              id: makeId(), name: String(f.get('name')).trim(), amount: Number(f.get('amount')), day: Number(f.get('day')),
              category: String(f.get('category')).trim().toLowerCase() || (adding === 'conta' ? 'contas' : 'assinaturas'),
            }
            update((d) =>
              adding === 'conta'
                ? { ...d, bills: [...d.bills, { ...base, only: f.get('once') ? month : undefined }] }
                : { ...d, subscriptions: [...d.subscriptions, { ...base, active: true, cycle: f.get('cycle') === 'anual' ? 'anual' : 'mensal', month: f.get('cycle') === 'anual' ? Number(f.get('month')) : undefined }] },
            )
          }}
        >
          <Field label="Nome" htmlFor="name"><input id="name" name="name" required autoFocus /></Field>
          <div className="grid-2">
            <Field label="Valor (R$)" htmlFor="amount"><input id="amount" name="amount" type="number" min={0.01} step="any" required /></Field>
            <Field label="Dia do vencimento" htmlFor="day"><input id="day" name="day" type="number" min={1} max={31} required /></Field>
            <Field label="Categoria" htmlFor="category"><input id="category" name="category" /></Field>
            {adding === 'assinatura' && (
              <>
                <Field label="Cobrança" htmlFor="cycle"><select id="cycle" name="cycle"><option value="mensal">Mensal</option><option value="anual">Anual</option></select></Field>
                <Field label="Mês (se anual)" htmlFor="month"><input id="month" name="month" type="number" min={1} max={12} defaultValue={Number(today.slice(5, 7))} /></Field>
              </>
            )}
          </div>
          {adding === 'conta' && <label className="inline"><input type="checkbox" name="once" /> Só em {monthName(month)}</label>}
        </Sheet>
      )}
    </>
  )
}

function Cards({ store }: { store: Store }) {
  const { data, today, update } = store
  const [form, setForm] = useState<{ kind: 'card' } | { kind: 'compra'; cardId: string } | null>(null)

  return (
    <>
      {data.cards.length === 0 && <p className="empty">Cadastre um cartão para acompanhar faturas e parcelas.</p>}
      {data.cards.map((card) => {
        const next = firstInvoiceMonth(card, today)
        const owed = data.cardPurchases
          .filter((p) => p.cardId === card.id)
          .reduce((s, p) => {
            const first = firstInvoiceMonth(card, p.date)
            let open = 0
            for (let i = 0; i < p.installments; i++)
              if (!data.payments.some((x) => x.key === `fatura:${card.id}:${addMonths(first, i)}`)) open += p.amount / p.installments
            return s + open
          }, 0)
        return (
          <section key={card.id} className="panel">
            <h2>Cartão {card.name}</h2>
            <span className="meta">fecha dia {card.closingDay}, vence dia {card.dueDay}</span>
            <Meter value={owed} max={card.limit} color={owed > card.limit * 0.7 ? 'var(--danger)' : 'var(--area-3)'} label="Limite usado" />
            <span className="meta">{money(owed)} comprometidos de {money(card.limit)}</span>
            {[0, 1, 2].map((n) => {
              const month = addMonths(next, n)
              const items = invoiceItems(card, data.cardPurchases, month)
              return (
                <details key={month} open={n === 0}>
                  <summary>Fatura de {monthName(month)}: {money(items.reduce((s, x) => s + x.value, 0))}</summary>
                  {items.map((x) => (
                    <div key={x.id} className="between">
                      <span>{x.description}<span className="meta">{x.installments > 1 ? `parcela ${x.part}/${x.installments}` : short(x.date)}</span></span>
                      <span className="row">
                        <span className="num">{money(x.value)}</span>
                        <ConfirmButton confirm="Excluir compra?" onConfirm={() => update((d) => ({ ...d, cardPurchases: d.cardPurchases.filter((p) => p.id !== x.id) }))}>×</ConfirmButton>
                      </span>
                    </div>
                  ))}
                </details>
              )
            })}
            <div className="row">
              <button className="btn" onClick={() => setForm({ kind: 'compra', cardId: card.id })}>Lançar compra</button>
              <ConfirmButton confirm="Excluir cartão e compras?" onConfirm={() => update((d) => ({ ...d, cards: d.cards.filter((c) => c.id !== card.id), cardPurchases: d.cardPurchases.filter((p) => p.cardId !== card.id) }))}>Excluir cartão</ConfirmButton>
            </div>
          </section>
        )
      })}
      <button className="btn ghost" onClick={() => setForm({ kind: 'card' })}>Novo cartão</button>

      {form?.kind === 'card' && (
        <Sheet title="Novo cartão" onClose={() => setForm(null)} onSubmit={(f) => update((d) => ({ ...d, cards: [...d.cards, { id: makeId(), name: String(f.get('name')).trim(), limit: Number(f.get('limit')), closingDay: Number(f.get('closing')), dueDay: Number(f.get('due')) }] }))}>
          <Field label="Apelido" htmlFor="name"><input id="name" name="name" required autoFocus /></Field>
          <p className="meta">Não informe número do cartão nem código de segurança.</p>
          <div className="grid-2">
            <Field label="Limite (R$)" htmlFor="limit"><input id="limit" name="limit" type="number" min={1} required /></Field>
            <Field label="Dia de fechamento" htmlFor="closing"><input id="closing" name="closing" type="number" min={1} max={31} required /></Field>
            <Field label="Dia de vencimento" htmlFor="due"><input id="due" name="due" type="number" min={1} max={31} required /></Field>
          </div>
        </Sheet>
      )}
      {form?.kind === 'compra' && (
        <Sheet title="Lançar compra" onClose={() => setForm(null)} onSubmit={(f) => update((d) => ({ ...d, cardPurchases: [...d.cardPurchases, { id: makeId(), cardId: form.cardId, date: String(f.get('date')), amount: Number(f.get('amount')), installments: Number(f.get('installments')), description: String(f.get('description')).trim(), category: String(f.get('category')).trim().toLowerCase() || 'outros' }] }))}>
          <Field label="Descrição" htmlFor="description"><input id="description" name="description" required autoFocus /></Field>
          <div className="grid-2">
            <Field label="Valor total (R$)" htmlFor="amount"><input id="amount" name="amount" type="number" min={0.01} step="any" required /></Field>
            <Field label="Parcelas" htmlFor="installments"><input id="installments" name="installments" type="number" min={1} max={36} required defaultValue={1} /></Field>
            <Field label="Data" htmlFor="date"><input id="date" name="date" type="date" required defaultValue={today} /></Field>
            <Field label="Categoria" htmlFor="category"><input id="category" name="category" /></Field>
          </div>
        </Sheet>
      )}
    </>
  )
}

function Ledger({ store }: { store: Store }) {
  const [open, setOpen] = useState(false)
  const { data, today, update } = store
  const recent = [...data.transactions].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 40)

  const remove = (id: string) =>
    update((d) => ({ ...d, transactions: d.transactions.filter((x) => x.id !== id), payments: d.payments.filter((p) => p.txId !== id) }))

  return (
    <>
      <button className="btn" onClick={() => setOpen(true)}>Novo lançamento</button>
      {recent.length === 0 && <p className="empty">Nenhum lançamento ainda.</p>}
      <ul className="list">
        {recent.map((t) => (
          <li key={t.id}>
            <div>
              <strong>{t.description || t.category}</strong>
              <div className="meta">{short(t.date)} · {t.category}</div>
            </div>
            <span className="num">{money(t.amount)}</span>
            <ConfirmButton confirm="Excluir?" onConfirm={() => remove(t.id)}>Excluir</ConfirmButton>
          </li>
        ))}
      </ul>
      {open && (
        <Sheet
          title="Novo lançamento"
          onClose={() => setOpen(false)}
          onSubmit={(f) => {
            const value = Math.abs(Number(f.get('amount')))
            update((d) => ({
              ...d,
              transactions: [...d.transactions, {
                id: makeId(), date: String(f.get('date')), amount: f.get('type') === 'entrada' ? value : -value,
                category: String(f.get('category')).trim().toLowerCase() || 'outros', description: String(f.get('description')).trim(),
              }],
            }))
          }}
        >
          <div className="grid-2">
            <Field label="Tipo" htmlFor="type"><select id="type" name="type" defaultValue="saida"><option value="saida">Despesa</option><option value="entrada">Entrada</option></select></Field>
            <Field label="Valor (R$)" htmlFor="amount"><input id="amount" name="amount" type="number" min={0.01} step={0.01} required inputMode="decimal" autoFocus /></Field>
            <Field label="Data" htmlFor="date"><input id="date" name="date" type="date" required defaultValue={today} /></Field>
            <Field label="Categoria" htmlFor="category"><input id="category" name="category" placeholder="mercado" /></Field>
          </div>
          <Field label="Descrição" htmlFor="description"><input id="description" name="description" /></Field>
        </Sheet>
      )}
    </>
  )
}

function Debts({ store }: { store: Store }) {
  const { data, today, update } = store
  const [adding, setAdding] = useState(false)
  const [extra, setExtra] = useState(0)

  const freeDate = (months: number) => monthName(addMonths(today.slice(0, 7), months))

  return (
    <>
      {data.debts.length === 0 && <p className="empty">Nenhuma dívida cadastrada.</p>}
      {data.debts.length > 0 && (
        <Field label="E se eu pagar a mais por mês (R$)?" htmlFor="extra"><input id="extra" type="number" min={0} value={extra || ''} onChange={(e) => setExtra(Number(e.target.value))} /></Field>
      )}
      {data.debts.map((d) => {
        const owed = debtBalance(data, d)
        const months = monthsToPayOff(owed, d.monthly, d.rate)
        const faster = extra > 0 ? monthsToPayOff(owed, d.monthly + extra, d.rate) : null
        return (
          <section key={d.id} className="panel">
            <h2>{d.name}</h2>
            <strong className="big">{money(owed)}</strong>
            <Meter value={d.balance - owed} max={d.balance} color="var(--area-3)" label="Quanto já foi pago" />
            <span className="meta">{money(d.monthly)} por mês, juros de {d.rate.toLocaleString('pt-BR')}% ao mês</span>
            {owed === 0 ? <p>★ Quitada!</p> : months === null ? <p className="warn-text">⚠ A parcela não cobre os juros: a dívida só cresce.</p> : <p>Livre em <strong>{freeDate(months)}</strong> ({months} parcelas).</p>}
            {faster !== null && owed > 0 && <p className="meta">Com {money(extra)} a mais: {freeDate(faster)}{months !== null ? `, ${months - faster} meses antes` : ''}.</p>}
            <ConfirmButton confirm="Excluir dívida?" onConfirm={() => update((x) => ({ ...x, debts: x.debts.filter((y) => y.id !== d.id) }))}>Excluir</ConfirmButton>
          </section>
        )
      })}
      <p className="meta">As parcelas aparecem em Contas. Marque como paga para abater o saldo.</p>
      <button className="btn ghost" onClick={() => setAdding(true)}>Nova dívida</button>
      {adding && (
        <Sheet title="Nova dívida" onClose={() => setAdding(false)} onSubmit={(f) => update((d) => ({ ...d, debts: [...d.debts, { id: makeId(), name: String(f.get('name')).trim(), balance: Number(f.get('balance')), monthly: Number(f.get('monthly')), rate: Number(f.get('rate')) || 0, day: Number(f.get('day')) }] }))}>
          <Field label="Nome" htmlFor="name"><input id="name" name="name" required autoFocus /></Field>
          <div className="grid-2">
            <Field label="Saldo devedor (R$)" htmlFor="balance"><input id="balance" name="balance" type="number" min={1} step="any" required /></Field>
            <Field label="Parcela (R$)" htmlFor="monthly"><input id="monthly" name="monthly" type="number" min={1} step="any" required /></Field>
            <Field label="Juros ao mês (%)" htmlFor="rate"><input id="rate" name="rate" type="number" min={0} max={30} step="any" defaultValue={0} /></Field>
            <Field label="Dia do vencimento" htmlFor="day"><input id="day" name="day" type="number" min={1} max={31} required /></Field>
          </div>
        </Sheet>
      )}
    </>
  )
}
