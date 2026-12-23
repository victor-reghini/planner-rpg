import { useState } from 'react'
import { diffDays } from '../domain/dates'
import { challengeBonus, challengeDays } from '../domain/game'
import { makeId, type Store } from '../store/useStore'
import { ConfirmButton, Field, Meter, Sheet } from './components'

export function Challenges({ store }: { store: Store }) {
  const { data, today, update } = store
  const [adding, setAdding] = useState(false)

  return (
    <>
      <button className="btn" onClick={() => setAdding(true)}>Novo desafio</button>
      {data.challenges.length === 0 && <p className="empty">Um desafio junta hábitos por alguns dias e paga moedas extras no fim.</p>}
      <ul className="list cards">
        {data.challenges.map((c) => {
          const done = challengeDays(data, c, today)
          const names = data.tasks.filter((t) => c.taskIds.includes(t.id)).map((t) => t.title)
          return (
            <li key={c.id}>
              <strong>{c.title}</strong>
              <span className="meta">{names.join(', ') || 'As tarefas deste desafio foram excluídas'}</span>
              <Meter value={done.length} max={c.days} color="var(--gold)" label={c.title} />
              <span className="meta">
                <span>{done.length >= c.days ? '★ Concluído' : `${done.length} de ${c.days} dias cumpridos`}</span>
                <span>começou há {diffDays(c.start, today)} dias</span>
                <span className="gold">prêmio: {challengeBonus(c)} moedas</span>
              </span>
              <ConfirmButton confirm="Excluir desafio?" onConfirm={() => update((d) => ({ ...d, challenges: d.challenges.filter((x) => x.id !== c.id) }))}>Excluir</ConfirmButton>
            </li>
          )
        })}
      </ul>
      {adding && (
        <Sheet
          title="Novo desafio"
          onClose={() => setAdding(false)}
          onSubmit={(f) => {
            const taskIds = f.getAll('tasks').map(String)
            if (!taskIds.length) return
            update((d) => ({ ...d, challenges: [...d.challenges, { id: makeId(), title: String(f.get('title')).trim(), days: Number(f.get('days')), start: today, taskIds }] }))
          }}
        >
          <Field label="Nome" htmlFor="title"><input id="title" name="title" required placeholder="30 dias em movimento" /></Field>
          <Field label="Quantos dias cumpridos" htmlFor="days"><input id="days" name="days" type="number" min={3} max={365} required defaultValue={21} /></Field>
          <p className="meta">Um dia conta quando todas as tarefas marcadas são concluídas.</p>
          {data.tasks.filter((t) => t.recurrence.kind !== 'unica').map((t) => (
            <label key={t.id} className="inline"><input type="checkbox" name="tasks" value={t.id} /> {t.title}</label>
          ))}
        </Sheet>
      )}
    </>
  )
}
