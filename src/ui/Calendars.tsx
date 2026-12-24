import { useState } from 'react'
import type { Calendar } from '../cloud/useCalendar'
import { makeId, type Store } from '../store/useStore'
import { ConfirmButton, Field } from './components'

const ago = (at: number) => new Date(at).toLocaleString('pt-BR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

export function Calendars({ store, calendar }: { store: Store; calendar: Calendar }) {
  const { data, update } = store
  const [url, setUrl] = useState('')
  const [error, setError] = useState('')
  if (!calendar.enabled) return null
  const imported = data.events.filter((e) => e.source === 'ics').length

  const connect = () => {
    const value = url.trim()
    if (!value.startsWith('https://calendar.google.com/calendar/ical/') || !value.endsWith('.ics'))
      return setError('Esse não é o endereço secreto no formato iCal. Ele começa com https://calendar.google.com/calendar/ical/ e termina em .ics.')
    if (data.calendars.some((c) => c.url === value)) return setError('Essa agenda já está conectada.')
    setError('')
    setUrl('')
    update((d) => ({ ...d, calendars: [...d.calendars, { id: makeId(), url: value }] }))
  }

  return (
    <section className="panel">
      <h2>Google Agenda</h2>
      {!calendar.signedIn ? (
        <p className="muted">Entre com Google na aba Herói para sincronizar sua agenda automaticamente.</p>
      ) : (
        <>
          {data.calendars.length > 0 && (
            <ul className="list">
              {data.calendars.map((feed) => {
                const s = calendar.status(feed)
                return (
                  <li key={feed.id} className="row">
                    <span>
                      <strong>{s?.name ?? 'Agenda'}</strong>
                      <span className={`meta ${s?.error ? 'warn-text' : ''}`}>{!s ? 'Lendo…' : s.error ?? `${s.events.length} ${s.events.length === 1 ? 'compromisso' : 'compromissos'} nos próximos 60 dias. Lida em ${ago(s.at)}.`}</span>
                    </span>
                    <ConfirmButton confirm="Desconectar?" onConfirm={() => update((d) => ({ ...d, calendars: d.calendars.filter((c) => c.id !== feed.id) }))}>Desconectar</ConfirmButton>
                  </li>
                )
              })}
            </ul>
          )}
          {data.calendars.length > 0 && <button className="btn ghost" onClick={calendar.refresh} disabled={calendar.loading}>{calendar.loading ? 'Atualizando…' : 'Atualizar agora'}</button>}
          {imported > 0 && data.calendars.length > 0 && (
            <ConfirmButton confirm={`Remover ${imported} importados?`} onConfirm={() => update((d) => ({ ...d, events: d.events.filter((e) => e.source !== 'ics') }))}>
              Remover os importados de arquivo (evita repetição)
            </ConfirmButton>
          )}
          <Field label="Endereço secreto no formato iCal" htmlFor="ical">
            <input id="ical" type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://calendar.google.com/calendar/ical/…" autoComplete="off" />
          </Field>
          <button className="btn" onClick={connect} disabled={!url.trim()}>Conectar agenda</button>
          {error && <p role="alert" className="warn-text">{error}</p>}
          <details>
            <summary>Onde acho esse endereço?</summary>
            <ol>
              <li>Abra o Google Agenda num navegador (de preferência no computador; o app do celular não mostra).</li>
              <li>Em Configurações, escolha a agenda na lista à esquerda.</li>
              <li>Em “Integrar agenda”, copie o “Endereço secreto no formato iCal”.</li>
            </ol>
            <p className="muted">Quem tiver esse endereço lê sua agenda, então trate como senha. Ele vai junto no backup.</p>
          </details>
        </>
      )}
    </section>
  )
}
