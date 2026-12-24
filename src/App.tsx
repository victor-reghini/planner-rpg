import { useEffect, useState } from 'react'
import { emptyData } from './domain/seed'
import { coinBalance, levelFor, rankTitle, streak, totalXp } from './domain/game'
import { useCalendar } from './cloud/useCalendar'
import { useCloud } from './cloud/useCloud'
import { useStore } from './store/useStore'
import { Account, ConflictBanner } from './ui/Account'
import { Agenda } from './ui/Agenda'
import { ClaudeSync } from './ui/ClaudeSync'
import { ConfirmButton, Meter } from './ui/components'
import { Body } from './ui/Body'
import { Finance } from './ui/Finance'
import { Hero } from './ui/Hero'
import { Library } from './ui/Library'
import { Modules } from './ui/Modules'
import { Nutrition } from './ui/Nutrition'
import { Training } from './ui/Training'
import { Plan } from './ui/Plan'
import { Today } from './ui/Today'

const TABS = [
  { id: 'hoje', label: 'Hoje' },
  { id: 'plano', label: 'Plano' },
  { id: 'agenda', label: 'Agenda' },
  { id: 'vida', label: 'Vida' },
  { id: 'heroi', label: 'Herói' },
] as const

const PAGES = { claude: ClaudeSync, treino: Training, nutricao: Nutrition, corpo: Body, leituras: Library, financas: Finance }

type Route = (typeof TABS)[number]['id'] | keyof typeof PAGES

const readRoute = (): Route => {
  const hash = location.hash.slice(1)
  return hash in PAGES || TABS.some((t) => t.id === hash) ? (hash as Route) : 'hoje'
}

export function App() {
  const store = useStore()
  const cloud = useCloud(store)
  const calendar = useCalendar(store, cloud)
  const { data, today, saved } = store
  const [route, setRoute] = useState<Route>(readRoute)

  useEffect(() => {
    const onHash = () => {
      setRoute(readRoute())
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  const go = (r: Route) => {
    setRoute(r)
    location.hash = r
  }

  const level = levelFor(totalXp(data.completions))

  const Page = route in PAGES ? PAGES[route as keyof typeof PAGES] : null
  const tab = Page && route !== 'claude' ? 'vida' : route

  return (
    <div className="app">
      <header className="hud">
        <div className="hud-level" aria-label={`Nível ${level.level}`}>
          <small>nível</small>
          <strong>{level.level}</strong>
        </div>
        <div className="hud-main">
          <div className="hud-line">
            <strong>{data.settings.name}</strong>
            <span className="muted">{rankTitle(level.level)}</span>
          </div>
          <Meter value={level.into} max={level.needed} color="var(--gold)" label="XP para o próximo nível" />
          <div className="hud-line small muted">
            <span>{level.into}/{level.needed} XP</span>
            <span>{streak(data.completions, today)} dias seguidos</span>
            <span className="gold">{coinBalance(data, today)} moedas</span>
          </div>
        </div>
        <button className="btn ghost" onClick={() => go('claude')} aria-current={route === 'claude' ? 'page' : undefined}>
          Claude
        </button>
      </header>

      <main>
        {!saved && <p className="banner warn">Este navegador não está salvando os dados. Faça um backup em Herói.</p>}
        <ConflictBanner cloud={cloud} />
        {data.isDemo && (
          <div className="banner">
            <span>Você está vendo dados de exemplo.</span>
            <ConfirmButton confirm="Apagar o exemplo?" onConfirm={() => store.update(() => emptyData())}>
              Começar do zero
            </ConfirmButton>
            {cloud.enabled && cloud.user === null && <button className="btn" onClick={() => go('heroi')}>Entrar</button>}
          </div>
        )}
        {route === 'hoje' && <Today store={store} go={() => go('plano')} />}
        {route === 'plano' && <Plan store={store} />}
        {route === 'agenda' && <Agenda store={store} calendar={calendar} />}
        {route === 'vida' && <Modules store={store} />}
        {route === 'heroi' && <Hero store={store} account={<Account cloud={cloud} demo={data.isDemo} />} signedIn={!!cloud.user} />}
        {Page && <Page store={store} />}
      </main>

      <nav className="tabs">
        {TABS.map((t) => (
          <button key={t.id} onClick={() => go(t.id)} aria-current={tab === t.id ? 'page' : undefined}>
            {t.label}
          </button>
        ))}
      </nav>
    </div>
  )
}
