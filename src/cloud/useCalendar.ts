// Agendas do Google: os compromissos ficam num cache do aparelho e entram só no cálculo do dia.
import { useCallback, useEffect, useRef, useState } from 'react'
import { addDays } from '../domain/dates'
import type { CalEvent, CalendarFeed } from '../domain/types'
import type { Store } from '../store/useStore'
import type { Cloud } from './useCloud'

const KEY = 'planner-rpg:calendar'
const STALE = 15 * 60_000

export interface Cached {
  name: string
  events: CalEvent[]
  at: number
  error?: string
}

type Cache = Record<string, Cached>

const MESSAGES: Record<string, string> = {
  'agenda-nao-encontrada': 'Endereço não encontrado. Copie de novo o endereço secreto no Google Agenda.',
  'agenda-fora': 'O Google Agenda não respondeu. Tento de novo depois.',
  'agenda-grande': 'Esta agenda é grande demais para ler.',
  'agenda-invalida': 'O endereço não devolveu uma agenda.',
  endereco: 'Use o endereço secreto no formato iCal do Google Agenda.',
  'sessao-invalida': 'Sua sessão expirou. Saia e entre de novo.',
}

const readCache = (): Cache => {
  try {
    return (JSON.parse(localStorage.getItem(KEY) ?? '{}') as Cache) || {}
  } catch {
    return {}
  }
}
const writeCache = (cache: Cache) => {
  try {
    Object.keys(cache).length ? localStorage.setItem(KEY, JSON.stringify(cache)) : localStorage.removeItem(KEY)
  } catch {
    // sem armazenamento: busca de novo na próxima abertura
  }
}

/** o cache é por endereço: trocar o endereço de uma agenda busca tudo de novo */
const keyOf = (feed: CalendarFeed) => `${feed.id}:${feed.url}`

export function useCalendar({ data, today, setExternal }: Store, cloud: Cloud) {
  const [cache, setCache] = useState<Cache>(readCache)
  const [loading, setLoading] = useState(false)
  const running = useRef(false)
  const state = useRef({ feeds: data.calendars, user: cloud.user, cache, today })
  state.current = { feeds: data.calendars, user: cloud.user, cache, today }

  const refresh = useCallback(async (force: boolean) => {
    const { feeds, user, today } = state.current
    if (!user || running.current) return
    const due = feeds.filter((f) => {
      const hit = state.current.cache[keyOf(f)]
      return force || !hit || Date.now() - hit.at > STALE
    })
    if (!due.length) return
    running.current = true
    setLoading(true)
    const results: Cache = {}
    for (const feed of due) {
      const old = state.current.cache[keyOf(feed)]
      const fail = (error: string) => (results[keyOf(feed)] = { name: old?.name ?? 'Agenda', events: old?.events ?? [], at: Date.now(), error })
      try {
        const res = await fetch('/api/calendar', {
          method: 'POST',
          headers: { Authorization: `Bearer ${await user.token()}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: feed.url, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, from: addDays(today, -1), to: addDays(today, 60) }),
        })
        const body = await res.json()
        if (!res.ok) fail(MESSAGES[body.error] ?? `O servidor respondeu com erro (${res.status}).`)
        else
          results[keyOf(feed)] = {
            name: body.name,
            at: Date.now(),
            events: (body.events as (Omit<CalEvent, 'id' | 'source'> & { uid: string })[]).map(({ uid, ...e }) => ({ ...e, id: `g:${feed.id}:${uid}:${e.date}:${e.start}`, source: 'google' })),
          }
      } catch {
        fail('Sem conexão. Mostrando a última leitura.')
      }
    }
    running.current = false
    setLoading(false)
    // saiu da conta enquanto buscava: não guarda nada
    if (state.current.user?.uid === user.uid) setCache((c) => ({ ...c, ...results }))
  }, [])

  const feeds = data.calendars.map(keyOf).join('|')

  // só o que está conectado conta; ao sair da conta, apaga tudo
  useEffect(() => {
    if (cloud.user === undefined) return
    setCache((c) => {
      const keep = Object.fromEntries(Object.entries(c).filter(([k]) => cloud.user && state.current.feeds.some((f) => keyOf(f) === k)))
      return Object.keys(keep).length === Object.keys(c).length ? c : keep
    })
  }, [cloud.user?.uid, cloud.user === null, feeds])

  useEffect(() => {
    writeCache(cache)
    setExternal(state.current.feeds.flatMap((f) => cache[keyOf(f)]?.events ?? []))
  }, [cache, feeds])

  useEffect(() => {
    refresh(false)
    const check = () => document.visibilityState === 'visible' && refresh(false)
    const id = setInterval(check, 60_000)
    document.addEventListener('visibilitychange', check)
    window.addEventListener('online', check)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', check)
      window.removeEventListener('online', check)
    }
    // `loading` na lista: uma agenda conectada durante outra leitura é buscada em seguida
  }, [cloud.user?.uid, feeds, today, loading])

  return { enabled: cloud.enabled, signedIn: !!cloud.user, loading, status: (feed: CalendarFeed) => cache[keyOf(feed)], refresh: () => refresh(true) }
}

export type Calendar = ReturnType<typeof useCalendar>
