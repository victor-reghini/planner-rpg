import type { ReactNode } from 'react'
import { useState } from 'react'
import { areaColor, AREAS } from '../domain/areas'
import { addDays, formatDuration } from '../domain/dates'
import { achievements, areaXp, coinBalance, levelFor } from '../domain/game'
import { demoData, emptyData } from '../domain/seed'
import { parseBackup } from '../store/storage'
import { makeId, type Store } from '../store/useStore'
import { ConfirmButton, Field, Meter, Sheet } from './components'
import { Radar } from './Radar'
import { Year } from './Year'

export function Hero({ store, account, signedIn }: { store: Store; account: ReactNode; signedIn: boolean }) {
  const { data, today, update } = store
  const [adding, setAdding] = useState(false)
  const [backup, setBackup] = useState('')
  const [message, setMessage] = useState('')
  const coins = coinBalance(data, today)

  const score = (area: (typeof AREAS)[number]['id'], until: string) => {
    const l = levelFor(areaXp(data.completions.filter((c) => c.date <= until), area), 60, 30)
    return l.level + l.into / l.needed
  }
  const axes = AREAS.map((a) => ({ label: a.attribute, value: score(a.id, today), before: score(a.id, addDays(today, -30)) }))

  const buy = (title: string, cost: number) =>
    update((d) => ({ ...d, purchases: [...d.purchases, { id: makeId(), title, cost, date: today }] }))

  const copyBackup = async () => {
    const text = JSON.stringify(data)
    try {
      await navigator.clipboard.writeText(text)
      setMessage('Backup copiado. Guarde em um lugar seguro.')
    } catch {
      setBackup(text)
      setMessage('Não consegui copiar sozinho. Selecione o texto abaixo e copie.')
    }
  }

  const restore = () => {
    try {
      const next = parseBackup(backup)
      update(() => next)
      setBackup('')
      setMessage('Backup restaurado.')
    } catch {
      setMessage('Este texto não é um backup válido do Planner RPG.')
    }
  }

  const settings = data.settings
  const setting = (key: keyof typeof settings, value: string | number) => update((d) => ({ ...d, settings: { ...d.settings, [key]: value } }))

  const minutes = (area: string) =>
    data.completions.filter((c) => c.area === area && c.date >= addDays(today, -6)).reduce((s, c) => s + c.minutes, 0)

  return (
    <>
      <h1>Herói</h1>
      <Radar axes={axes} />
      <Year store={store} />

      <section className="panel">
        <h2>Atributos</h2>
        <p className="meta">Nos últimos 7 dias: {formatDuration(minutes('estudos'))} de estudo e {formatDuration(minutes('profissional'))} de trabalho em missões.</p>
        {AREAS.map((a) => {
          const l = levelFor(areaXp(data.completions, a.id), 60, 30)
          return (
            <div key={a.id} className="category">
              <span>{a.attribute}</span>
              <Meter value={l.into} max={l.needed} color={areaColor(a.id)} label={a.attribute} />
              <span className="num">nível {l.level}</span>
            </div>
          )
        })}
      </section>

      <div className="title-row">
        <h2>Loja de recompensas</h2>
        <button className="btn ghost" onClick={() => setAdding(true)}>Nova recompensa</button>
      </div>
      <ul className="list">
        {data.rewards.map((r) => (
          <li key={r.id}>
            <div>
              <strong>{r.title}</strong>
              <div className="meta gold">{r.cost} moedas</div>
            </div>
            <ConfirmButton confirm="Excluir?" onConfirm={() => update((d) => ({ ...d, rewards: d.rewards.filter((x) => x.id !== r.id) }))}>
              Excluir
            </ConfirmButton>
            <button className="btn" disabled={coins < r.cost} onClick={() => buy(r.title, r.cost)}>Resgatar</button>
          </li>
        ))}
      </ul>
      {data.purchases.length > 0 && (
        <p className="meta">Último resgate: {data.purchases[data.purchases.length - 1]!.title}</p>
      )}

      <h2>Conquistas</h2>
      <ul className="badges">
        {achievements(data, today).map((a) => (
          <li key={a.title} className={a.have >= a.need ? 'earned' : ''}>
            <strong>{a.have >= a.need ? '★' : '☆'} {a.title}</strong>
            <span className="meta">{a.desc}</span>
            <span className="meta">{Math.min(a.have, a.need)}/{a.need}</span>
          </li>
        ))}
      </ul>

      <section className="panel">
        <h2>Ajustes</h2>
        <div className="grid-2">
          <Field label="Seu nome" htmlFor="name"><input id="name" value={settings.name} onChange={(e) => setting('name', e.target.value)} /></Field>
          <Field label="Altura (cm)" htmlFor="height">
            <input id="height" type="number" min={0} max={250} value={settings.heightCm || ''} onChange={(e) => setting('heightCm', Number(e.target.value))} />
          </Field>
          <Field label="Ano de nascimento" htmlFor="birth">
            <input id="birth" type="number" min={1900} max={2100} value={settings.birthYear || ''} onChange={(e) => setting('birthYear', Number(e.target.value))} />
          </Field>
          <Field label="Sexo (para os cálculos)" htmlFor="sex">
            <select id="sex" value={settings.sex} onChange={(e) => setting('sex', e.target.value)}><option value="m">Masculino</option><option value="f">Feminino</option></select>
          </Field>
          <Field label="Nível de atividade" htmlFor="activity">
            <select id="activity" value={settings.activity} onChange={(e) => setting('activity', Number(e.target.value))}>
              <option value={1.2}>Sedentário</option><option value={1.375}>Leve</option><option value={1.55}>Moderado</option><option value={1.725}>Intenso</option>
            </select>
          </Field>
          <Field label="Objetivo do corpo" htmlFor="objective">
            <select id="objective" value={settings.objective} onChange={(e) => setting('objective', e.target.value)}><option value="perder">Perder peso</option><option value="manter">Manter</option><option value="ganhar">Ganhar massa</option></select>
          </Field>
          <Field label="Meta de água (ml)" htmlFor="water">
            <input id="water" type="number" min={0} step={100} value={settings.waterTargetMl} onChange={(e) => setting('waterTargetMl', Number(e.target.value))} />
          </Field>
          <Field label="Acordo às" htmlFor="wake"><input id="wake" type="time" value={settings.wake} onChange={(e) => e.target.value && setting('wake', e.target.value)} /></Field>
          <Field label="Durmo às" htmlFor="sleep"><input id="sleep" type="time" value={settings.sleep} onChange={(e) => e.target.value && setting('sleep', e.target.value)} /></Field>
          <Field label="Limite de tela (min)" htmlFor="screen">
            <input id="screen" type="number" min={0} max={1440} value={settings.screenLimitMinutes} onChange={(e) => setting('screenLimitMinutes', Number(e.target.value))} />
          </Field>
        </div>
      </section>

      {account}

      <section className="panel">
        <h2>Seus dados</h2>
        <p className="muted">{signedIn ? 'O que você mudar aqui também muda na nuvem.' : 'Sem login, tudo fica salvo só neste navegador. Copie um backup de vez em quando.'}</p>
        <div className="row">
          <button className="btn" onClick={copyBackup}>Copiar backup</button>
          <ConfirmButton confirm="Apagar tudo?" onConfirm={() => update(() => emptyData())}>Apagar tudo</ConfirmButton>
          <ConfirmButton confirm="Substituir pelo exemplo?" onConfirm={() => update(() => demoData(today))}>Carregar exemplo</ConfirmButton>
        </div>
        <Field label="Restaurar backup" htmlFor="backup">
          <textarea id="backup" rows={3} value={backup} onChange={(e) => setBackup(e.target.value)} placeholder="Cole aqui o backup" />
        </Field>
        {backup && <ConfirmButton confirm="Substituir os dados atuais?" onConfirm={restore}>Restaurar</ConfirmButton>}
        {message && <p role="status">{message}</p>}
      </section>

      {adding && (
        <Sheet
          title="Nova recompensa"
          onClose={() => setAdding(false)}
          onSubmit={(f) => update((d) => ({ ...d, rewards: [...d.rewards, { id: makeId(), title: String(f.get('title')).trim(), cost: Number(f.get('cost')) }] }))}
        >
          <Field label="Recompensa" htmlFor="title"><input id="title" name="title" required autoFocus /></Field>
          <Field label="Custo em moedas" htmlFor="cost"><input id="cost" name="cost" type="number" min={1} required defaultValue={50} /></Field>
        </Sheet>
      )}
    </>
  )
}
