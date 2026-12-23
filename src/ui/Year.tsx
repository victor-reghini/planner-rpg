import { useEffect, useRef, useState } from 'react'
import { AREAS, areaById } from '../domain/areas'
import { addDays, formatDay, weekday } from '../domain/dates'
import { balance } from '../domain/game'
import type { Store } from '../store/useStore'
import { Meter } from './components'

/** um quadrado por dia do ano, mais escuro com mais missões */
export function Year({ store }: { store: Store }) {
  const { data, today } = store
  const [picked, setPicked] = useState(today)
  const heat = useRef<HTMLDivElement>(null)
  // abre mostrando as semanas recentes, não janeiro
  useEffect(() => {
    const box = heat.current
    const cell = box?.querySelector<HTMLElement>('.today')
    if (box && cell) box.scrollLeft = cell.offsetLeft - box.offsetLeft - box.clientWidth + 40
  }, [today])
  const year = today.slice(0, 4)
  const counts = new Map<string, number>()
  for (const c of data.completions) counts.set(c.date, (counts.get(c.date) ?? 0) + 1)
  const days: string[] = []
  for (let d = `${year}-01-01`; d.startsWith(year); d = addDays(d, 1)) days.push(d)
  const inYear = <T extends { date: string }>(list: T[]) => list.filter((x) => x.date.startsWith(year))
  const numbers = [
    [inYear(data.completions).length, 'missões'],
    [inYear(data.workouts).length, 'treinos'],
    [Math.round(inYear(data.workouts).reduce((s, w) => s + (w.distanceKm ?? 0), 0)), 'km'],
    [data.books.filter((b) => b.finishedAt?.startsWith(year)).length, 'livros'],
    [Math.round(inYear(data.focus).reduce((s, f) => s + f.minutes, 0) / 60), 'h de foco'],
    [counts.size && [...counts.keys()].filter((d) => d.startsWith(year)).length, 'dias ativos'],
  ] as const
  const { scores, average } = balance(data.completions, AREAS.map((a) => a.id), today)
  const sorted = [...scores].sort((a, b) => b.score - a.score)
  const level = (n = 0) => (n === 0 ? 0 : n === 1 ? 1 : n <= 3 ? 2 : 3)

  return (
    <>
      <section className="panel">
        <h2>Equilíbrio: {average.toFixed(1).replace('.', ',')} de 10</h2>
        <span className="meta">
          <span>Mais forte: {areaById(sorted[0]!.area).name}</span>
          <span>Pede atenção: {areaById(sorted.at(-1)!.area).name}</span>
        </span>
        {scores.map((s) => (
          <div key={s.area} className="category">
            <span>{areaById(s.area).name}</span>
            <Meter value={s.score} max={10} label={areaById(s.area).name} />
            <span className="num">{s.score.toFixed(1).replace('.', ',')}</span>
          </div>
        ))}
      </section>

      <section className="panel">
        <h2>Seu {year}</h2>
        <div className="numbers">
          {numbers.map(([n, label]) => <div key={label}><strong>{n}</strong><span className="meta">{label}</span></div>)}
        </div>
        <span className="meta">{formatDay(picked, { day: 'numeric', month: 'long' })}: {counts.get(picked) ?? 0} {counts.get(picked) === 1 ? 'missão' : 'missões'}</span>
        <div className="heat" ref={heat}>
          {Array.from({ length: weekday(days[0]!) }, (_, i) => <span key={`pad${i}`} />)}
          {days.map((d) => (
            <button key={d} className={`h${level(counts.get(d))} ${d === today ? 'today' : ''}`} tabIndex={-1} aria-label={`${formatDay(d)}: ${counts.get(d) ?? 0}`} onPointerEnter={() => setPicked(d)} onClick={() => setPicked(d)} />
          ))}
        </div>
        <div className="legend"><span>menos</span><span className="heat-key"><i className="h0" /><i className="h1" /><i className="h2" /><i className="h3" /></span><span>mais</span></div>
      </section>
    </>
  )
}
