import { useState } from 'react'
import { formatDay } from '../domain/dates'
import { addMonths, money } from '../domain/finance'
import { cashflow, monthReport } from '../domain/ledger'
import type { Store } from '../store/useStore'
import { Meter } from './components'

const monthName = (m: string) => formatDay(`${m}-01`, { month: 'long', year: 'numeric' })
const shortMonth = (m: string) => formatDay(`${m}-01`, { month: 'short' }).replace('.', '')
const IN = 'var(--area-1)'
const OUT = 'var(--area-2)'

export function Report({ store }: { store: Store }) {
  const { data, today } = store
  const [month, setMonth] = useState(today.slice(0, 7))
  const report = monthReport(data, month)
  const flow = cashflow(data, month)
  const [picked, setPicked] = useState('')
  const shown = flow.find((f) => f.month === picked) ?? flow[flow.length - 1]!
  const max = Math.max(1, ...flow.flatMap((f) => [f.received, f.spent]))
  const top = Math.max(1, ...report.categories.map((c) => c.value))

  return (
    <>
      <div className="between">
        <button className="btn ghost" aria-label="Mês anterior" onClick={() => { setMonth(addMonths(month, -1)); setPicked('') }}>‹</button>
        <strong>{monthName(month)}</strong>
        <button className="btn ghost" aria-label="Próximo mês" onClick={() => { setMonth(addMonths(month, 1)); setPicked('') }}>›</button>
      </div>

      <div className="stats">
        <div><span className="meta">Entradas</span><strong>{money(report.received)}</strong></div>
        <div><span className="meta">Saídas</span><strong>{money(report.spent)}</strong></div>
        <div><span className="meta">Saldo do mês</span><strong className={report.net < 0 ? 'warn-text' : ''}>{money(report.net)}</strong></div>
      </div>

      <figure className="chart">
        <figcaption>
          <strong>Últimos 6 meses</strong>
          <span className="readout">{shortMonth(shown.month)}: {money(shown.received)} entraram, {money(shown.spent)} saíram</span>
        </figcaption>
        <div className="pairs">
          {flow.map((f) => (
            <button
              type="button"
              key={f.month}
              className={f.month === shown.month ? 'on' : ''}
              onPointerEnter={() => setPicked(f.month)}
              onFocus={() => setPicked(f.month)}
              onClick={() => setPicked(f.month)}
              aria-label={`${monthName(f.month)}: ${money(f.received)} de entradas, ${money(f.spent)} de saídas`}
            >
              <i style={{ height: `${(f.received / max) * 100}%`, background: IN }} />
              <i style={{ height: `${(f.spent / max) * 100}%`, background: OUT }} />
            </button>
          ))}
        </div>
        <div className="axis" aria-hidden="true">{flow.map((f) => <span key={f.month}>{shortMonth(f.month)}</span>)}</div>
        <div className="legend">
          <span><b className="swatch" style={{ background: IN }} />Entradas</span>
          <span><b className="swatch" style={{ background: OUT }} />Saídas</span>
        </div>
        <details>
          <summary>Ver em tabela</summary>
          <table className="table">
            <thead><tr><th>Mês</th><th>Entradas</th><th>Saídas</th></tr></thead>
            <tbody>{flow.map((f) => <tr key={f.month}><td>{shortMonth(f.month)}</td><td>{money(f.received)}</td><td>{money(f.spent)}</td></tr>)}</tbody>
          </table>
        </details>
      </figure>

      <section className="panel">
        <h2>Para onde foi</h2>
        {report.categories.length === 0 && <p className="meta">Sem gastos neste mês.</p>}
        {report.categories.map((c) => {
          const change = c.value - c.previous
          return (
            <div key={c.name}>
              <div className="between">
                <span>{c.name}</span>
                <span className="num">{money(c.value)}</span>
              </div>
              <Meter value={c.value} max={top} label={c.name} />
              <span className="meta">
                {Math.round(c.share * 100)}% das saídas
                {report.previousSpent > 0 && (Math.abs(change) < 0.005 ? ' · igual ao mês anterior' : ` · ${change > 0 ? '▲' : '▼'} ${money(Math.abs(change))} que o mês anterior`)}
              </span>
            </div>
          )
        })}
      </section>
      <p className="meta">Conta o que está no extrato e nos lançamentos. Transferências ficam de fora.</p>
    </>
  )
}
