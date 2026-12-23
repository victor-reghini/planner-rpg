import { useState } from 'react'

export interface Axis {
  label: string
  value: number
  before: number
}

/** Gráfico radar: um vértice por eixo (6 áreas = hexágono). */
export function Radar({ axes }: { axes: Axis[] }) {
  const [picked, setPicked] = useState<number | null>(null)
  const n = axes.length
  const max = Math.max(5, Math.ceil(Math.max(...axes.map((a) => a.value))))
  const CX = 180, CY = 145, R = 100
  const at = (i: number, r: number): [number, number] => {
    const angle = (Math.PI * 2 * i) / n - Math.PI / 2
    return [CX + Math.cos(angle) * r, CY + Math.sin(angle) * r]
  }
  const polygon = (radius: (i: number) => number) => axes.map((_, i) => at(i, radius(i)).join(',')).join(' ')
  const show = picked === null ? null : axes[picked]!

  return (
    <figure className="chart radar">
      <figcaption>
        <strong>Ficha do personagem</strong>
        <span className="readout">
          {show ? `${show.label}: nível ${show.value.toFixed(1).replace('.', ',')} (antes ${show.before.toFixed(1).replace('.', ',')})` : 'Toque num atributo'}
        </span>
      </figcaption>
      <svg viewBox="0 0 360 290" role="img" aria-label={axes.map((a) => `${a.label} nível ${Math.floor(a.value)}`).join(', ')}>
        {[0.25, 0.5, 0.75, 1].map((k) => (
          <polygon key={k} points={polygon(() => R * k)} className="ring" />
        ))}
        {axes.map((a, i) => (
          <line key={a.label} x1={CX} y1={CY} x2={at(i, R)[0]} y2={at(i, R)[1]} className="ring" />
        ))}
        <polygon points={polygon((i) => (axes[i]!.before / max) * R)} className="before" />
        <polygon points={polygon((i) => (axes[i]!.value / max) * R)} className="now" />
        {axes.map((a, i) => {
          const [x, y] = at(i, (a.value / max) * R)
          const [lx, ly] = at(i, R + 16)
          const anchor = Math.abs(lx - CX) < 10 ? 'middle' : lx > CX ? 'start' : 'end'
          return (
            <g key={a.label} onPointerEnter={() => setPicked(i)} onClick={() => setPicked(i)} className="vertex">
              <circle cx={x} cy={y} r={4.5} />
              <text x={lx} y={ly - 2} textAnchor={anchor}>{a.label}</text>
              <text x={lx} y={ly + 12} textAnchor={anchor} className="sub">nv {Math.floor(a.value)}</text>
              <circle cx={at(i, R)[0]} cy={at(i, R)[1]} r={24} className="hit" />
            </g>
          )
        })}
      </svg>
      <div className="legend">
        <span><i className="now" />Hoje</span>
        <span><i className="before" />Há 30 dias</span>
      </div>
    </figure>
  )
}
