import { useState } from 'react'
import { applyImport, buildPrompt, parseImport, type ImportResult } from '../domain/claudeImport'
import { makeId, type Store } from '../store/useStore'

export function ClaudeSync({ store }: { store: Store }) {
  const { today, update } = store
  const [answer, setAnswer] = useState('')
  const [preview, setPreview] = useState<ImportResult | null>(null)
  const [message, setMessage] = useState('')
  const [copied, setCopied] = useState(false)
  const prompt = buildPrompt(today)

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(prompt)
      setCopied(true)
    } catch {
      setMessage('Não consegui copiar sozinho. Abra "Ver o pedido" e copie o texto.')
    }
  }

  const read = () => {
    try {
      setPreview(parseImport(answer))
      setMessage('')
    } catch (e) {
      setPreview(null)
      setMessage((e as Error).message)
    }
  }

  const confirm = () => {
    if (!preview) return
    update((d) => applyImport(d, preview, today, makeId))
    setPreview(null)
    setAnswer('')
    setMessage('Dados importados.')
  }

  const count = preview ? [preview.metrics, preview.transactions, preview.tasks, preview.workouts, preview.meals, preview.body].reduce((s, x) => s + x.length, 0) : 0

  return (
    <>
      <h1>Importar pelo Claude</h1>
      <p className="muted">Envie ao Claude prints do app de saúde, de corrida, do tempo de tela ou do extrato, ou a foto de um prato. Ele transforma em dados e você cola a resposta aqui.</p>

      <ol className="steps">
        <li>
          <h2>Copie o pedido</h2>
          <button className="btn" onClick={copy}>{copied ? 'Pedido copiado ✓' : 'Copiar pedido'}</button>
          <details>
            <summary>Ver o pedido</summary>
            <pre>{prompt}</pre>
          </details>
        </li>
        <li>
          <h2>Cole no app do Claude e anexe os prints</h2>
          <p className="meta">Antes de enviar um extrato, cubra número de conta, CPF e outros dados que o planner não usa.</p>
        </li>
        <li>
          <h2>Cole a resposta aqui</h2>
          <textarea id="answer" rows={7} value={answer} aria-label="Resposta do Claude" onChange={(e) => { setAnswer(e.target.value); setPreview(null) }} placeholder='{ "tipo": "planner-rpg", ... }' />
          <button className="btn" onClick={read} disabled={!answer.trim()}>Conferir dados</button>
        </li>
      </ol>

      {preview && (
        <section className="panel">
          <h2>Confira antes de importar</h2>
          <ul>
            {preview.metrics.map((m, i) => (
              <li key={`m${i}`}>
                {m.date}: {[
                  m.sleepHours !== undefined && `sono ${m.sleepHours} h`,
                  m.steps !== undefined && `${m.steps} passos`,
                  m.workoutMinutes !== undefined && `treino ${m.workoutMinutes} min`,
                  m.screenMinutes !== undefined && `tela ${m.screenMinutes} min`,
                  m.waterMl !== undefined && `água ${m.waterMl} ml`,
                ].filter(Boolean).join(', ')}
              </li>
            ))}
            {preview.transactions.map((t, i) => (
              <li key={`t${i}`}>{t.date}: {t.description || t.category}, R$ {t.amount.toFixed(2).replace('.', ',')}</li>
            ))}
            {preview.tasks.map((t, i) => <li key={`k${i}`}>Tarefa: {t.title}</li>)}
            {preview.workouts.map((w, i) => <li key={`w${i}`}>{w.date}: {w.title}, {w.minutes} min{w.distanceKm ? `, ${w.distanceKm} km` : ''}</li>)}
            {preview.meals.map((m, i) => <li key={`r${i}`}>{m.date}: {m.name}, {m.kcal} kcal</li>)}
            {preview.body.map((b, i) => <li key={`b${i}`}>{b.date}: medidas{b.weight ? `, ${b.weight} kg` : ''}</li>)}
          </ul>
          {preview.warnings.map((w, i) => <p key={i} className="warn-text">⚠ {w}</p>)}
          <button className="btn" onClick={confirm} disabled={!count}>Importar {count} {count === 1 ? 'item' : 'itens'}</button>
        </section>
      )}
      {message && <p role="status">{message}</p>}
    </>
  )
}
