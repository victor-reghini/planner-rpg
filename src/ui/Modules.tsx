import { addDays, formatDuration, weekStart } from '../domain/dates'
import { dueSoon, money, monthSummary } from '../domain/finance'
import { latest, targets, totals } from '../domain/nutrition'
import type { Store } from '../store/useStore'
import { DayBars, last7 } from './components'

export function Modules({ store }: { store: Store }) {
  const { data, today } = store
  const week = data.workouts.filter((w) => w.date >= weekStart(today) && w.date <= today)
  const kcal = totals(data.meals.filter((m) => m.date === today)).kcal
  const goal = targets(data.settings, data.body, today)
  const weight = latest(data.body, 'weight')
  const reading = data.books.find((b) => b.status === 'lendo')
  const finances = monthSummary(data, today.slice(0, 7))
  const due = dueSoon(data, today).length
  const studyWeek = data.completions.filter((c) => c.area === 'estudos' && c.date >= addDays(today, -6)).reduce((s, c) => s + c.minutes, 0)
  const workWeek = data.completions.filter((c) => c.area === 'profissional' && c.date >= addDays(today, -6)).reduce((s, c) => s + c.minutes, 0)

  const cards = [
    { id: 'treino', name: 'Treino', big: `${week.length} ${week.length === 1 ? 'treino' : 'treinos'}`, meta: `nesta semana, ${formatDuration(week.reduce((s, w) => s + w.minutes, 0))}`, area: 4 },
    { id: 'nutricao', name: 'Alimentação', big: `${kcal} kcal`, meta: `hoje, meta de ${goal.kcal}`, area: 6 },
    { id: 'corpo', name: 'Corpo', big: weight ? `${weight.toLocaleString('pt-BR')} kg` : 'Sem medidas', meta: 'peso, gordura, medidas e sono', area: 6 },
    { id: 'leituras', name: 'Biblioteca', big: reading?.title ?? `${data.books.length} livros`, meta: reading ? `página ${reading.page} de ${reading.pages}` : 'na sua estante', area: 5 },
    { id: 'financas', name: 'Finanças', big: finances.income ? money(finances.free) : 'Configurar', meta: finances.income ? (due ? `⚠ ${due} a vencer` : 'livre este mês') : 'informe sua renda', area: 3 },
  ]

  return (
    <>
      <h1>Vida</h1>
      <div className="modules">
        {cards.map((c) => (
          <a key={c.id} href={`#${c.id}`} className="module" style={{ borderTopColor: `var(--area-${c.area})` }}>
            <span>{c.name}</span>
            <strong>{c.big}</strong>
            <span className="meta">{c.meta}</span>
          </a>
        ))}
      </div>
      <section className="panel">
        <h2>Estudos e trabalho</h2>
        <p className="meta">Nos últimos 7 dias: {formatDuration(studyWeek)} de estudo e {formatDuration(workWeek)} de trabalho em missões.</p>
      </section>
      <DayBars
        title="Tempo de tela"
        color="var(--area-5)"
        format={formatDuration}
        limit={data.settings.screenLimitMinutes}
        limitLabel="limite"
        points={last7(today).map((date) => ({ date, value: data.metrics.find((m) => m.date === date)?.screenMinutes }))}
      />
    </>
  )
}
