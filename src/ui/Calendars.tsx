import type { Calendar } from '../cloud/useCalendar'
import type { Store } from '../store/useStore'
import { ConfirmButton } from './components'

const ago = (at: number) => new Date(at).toLocaleString('pt-BR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

export function Calendars({ store, calendar }: { store: Store; calendar: Calendar }) {
  const { data, update } = store
  if (!calendar.enabled) return null
  const { account } = calendar
  const imported = data.events.filter((e) => e.source === 'ics').length

  const toggle = (id: string) =>
    update((d) => ({ ...d, skippedCalendars: d.skippedCalendars.includes(id) ? d.skippedCalendars.filter((x) => x !== id) : [...d.skippedCalendars, id].sort() }))

  return (
    <section className="panel">
      <h2>Google Agenda</h2>
      {calendar.message && <p role="alert" className="warn-text">{calendar.message}</p>}
      {!calendar.signedIn ? (
        <p className="muted">Entre com Google na aba Herói para conectar sua agenda.</p>
      ) : !account ? (
        <p className="muted">Verificando a conexão…</p>
      ) : !account.connected ? (
        <>
          <p className="muted">Seus compromissos entram no planejamento do dia, e você pode enviar as missões para a agenda.</p>
          {account.error && <p className="warn-text">{account.error}</p>}
          <button className="btn" onClick={calendar.connect}>Conectar Google Agenda</button>
          <p className="meta">Se o Google avisar que o app não foi verificado, toque em “Avançado” e continue.</p>
        </>
      ) : (
        <>
          <p className="muted">Conectado como {account.email}.</p>
          <span className={`meta ${account.error ? 'warn-text' : ''}`}>
            {account.error ?? `${account.events.length} ${account.events.length === 1 ? 'compromisso' : 'compromissos'} nos próximos 60 dias. Lida em ${ago(account.at)}.`}
          </span>
          {account.calendars.map((c) => (
            <label key={c.id} className="inline">
              <input type="checkbox" checked={!data.skippedCalendars.includes(c.id)} onChange={() => toggle(c.id)} />
              {c.name}
              {c.failed && <span className="meta warn-text">não consegui ler</span>}
            </label>
          ))}
          <button className="btn ghost" onClick={calendar.refresh} disabled={calendar.loading}>{calendar.loading ? 'Atualizando…' : 'Atualizar agora'}</button>
          <h3>Missões na agenda</h3>
          {account.missions ? (
            <>
              <span className="meta">
                {account.sent
                  ? `${account.sent.count} ${account.sent.count === 1 ? 'missão' : 'missões'} dos próximos 7 dias na agenda Planner RPG. Enviadas em ${ago(account.sent.at)}.`
                  : 'Enviando para a agenda Planner RPG…'}
              </span>
              <ConfirmButton confirm="Apagar a agenda Planner RPG?" onConfirm={calendar.stopMissions}>Parar de enviar as missões</ConfirmButton>
            </>
          ) : data.isDemo ? (
            <p className="meta">Para enviar as missões, saia dos dados de exemplo em “Começar do zero”.</p>
          ) : (
            <>
              <p className="meta">Cria uma agenda separada, “Planner RPG”, e mantém nela as missões dos próximos 7 dias.</p>
              <button className="btn" onClick={calendar.startMissions} disabled={!calendar.ready || calendar.busy}>
                {calendar.busy ? 'Enviando…' : 'Enviar missões para a agenda'}
              </button>
            </>
          )}
          {imported > 0 && (
            <ConfirmButton confirm={`Remover ${imported} importados?`} onConfirm={() => update((d) => ({ ...d, events: d.events.filter((e) => e.source !== 'ics') }))}>
              Remover os importados de arquivo (evita repetição)
            </ConfirmButton>
          )}
          <ConfirmButton confirm={account.missions ? 'Desconectar e apagar a agenda Planner RPG?' : 'Desconectar a agenda?'} onConfirm={calendar.disconnect}>
            Desconectar
          </ConfirmButton>
        </>
      )}
    </section>
  )
}
