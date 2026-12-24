// Google Agenda: os compromissos ficam num cache do aparelho e entram só no cálculo do dia.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { addDays } from '../domain/dates'
import { calendarMissions } from '../domain/missions'
import type { CalEvent } from '../domain/types'
import type { Store } from '../store/useStore'
import type { Cloud } from './useCloud'

const KEY = 'planner-rpg:google'
const STALE = 15 * 60_000

export interface GoogleCalendar {
  id: string
  name: string
  primary: boolean
  failed: boolean
}

interface Cache {
  uid: string
  at: number
  skip: string
  connected: boolean
  email?: string
  calendars: GoogleCalendar[]
  events: CalEvent[]
  error?: string
  /** as missões estão sendo enviadas para a agenda Planner RPG */
  missions?: boolean
  sent?: { at: number; count: number }
}

const MESSAGES: Record<string, string> = {
  ok: '',
  negado: 'Você não autorizou o acesso à agenda.',
  expirou: 'O pedido expirou. Toque em conectar de novo.',
  falha: 'O Google não concluiu a conexão. Tente de novo.',
  'outra-conta': 'Autorize com a mesma conta Google que você usa para entrar no app.',
  'permissao-incompleta': 'Marque todas as permissões de agenda na tela do Google para conectar.',
  'google-nao-configurado': 'A conexão com o Google Agenda ainda não foi configurada no servidor.',
  'google-fora': 'O Google Agenda não respondeu. Tento de novo depois.',
  'sessao-invalida': 'Sua sessão expirou. Saia e entre de novo.',
  'sem-email': 'Sua conta precisa de um e-mail verificado.',
}

/** resultado que o Google devolve ao voltar para o app, lido uma vez e tirado do endereço */
const returned = (() => {
  if (typeof location === 'undefined') return null
  const url = new URL(location.href)
  const result = url.searchParams.get('google')
  if (result === null) return null
  url.searchParams.delete('google')
  history.replaceState(null, '', url)
  return result
})()

const readCache = (): Cache | null => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? 'null') as Cache | null
  } catch {
    return null
  }
}
const writeCache = (cache: Cache | null) => {
  try {
    cache ? localStorage.setItem(KEY, JSON.stringify(cache)) : localStorage.removeItem(KEY)
  } catch {
    // sem armazenamento: busca de novo na próxima abertura
  }
}

export function useCalendar({ data, today, setExternal }: Store, cloud: Cloud) {
  const [cache, setCache] = useState<Cache | null>(readCache)
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState(returned ? (MESSAGES[returned] ?? MESSAGES.falha!) : '')
  const running = useRef(false)
  /** ao voltar do Google, ignora o que estava guardado */
  const fresh = useRef(returned === 'ok')
  const skip = data.skippedCalendars.join('|')
  const state = useRef({ user: cloud.user, cache, today, skipped: data.skippedCalendars })
  state.current = { user: cloud.user, cache, today, skipped: data.skippedCalendars }

  const post = async (action: string, body: unknown) => {
    const res = await fetch(`/api/google/${action}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${await state.current.user!.token()}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    const json = await res.json()
    if (!res.ok) throw new Error(MESSAGES[json.error] ?? `O servidor respondeu com erro (${res.status}).`)
    return json
  }

  const refresh = useCallback(async (force: boolean) => {
    const { user, cache, today, skipped } = state.current
    if (!user || running.current) return
    const known = cache?.uid === user.uid ? cache : null
    if (!force && !fresh.current && known && known.skip === skipped.join('|') && Date.now() - known.at < STALE) return
    running.current = true
    fresh.current = false
    setLoading(true)
    let next: Cache
    const base = { uid: user.uid, at: Date.now(), skip: skipped.join('|') }
    try {
      const body = await post('events', { from: addDays(today, -1), to: addDays(today, 60), timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, skip: skipped })
      if (body.expired) setMessage('O acesso à sua agenda foi revogado ou venceu. Conecte de novo.')
      next = {
        ...base,
        connected: !!body.connected,
        email: body.email,
        missions: !!body.missions,
        sent: known?.sent,
        calendars: body.calendars ?? [],
        events: ((body.events ?? []) as (Omit<CalEvent, 'id' | 'source'> & { uid: string })[]).map(({ uid, ...e }) => ({ ...e, id: `g:${uid}:${e.date}:${e.start}`, source: 'google' })),
      }
    } catch (e) {
      const error = e instanceof TypeError || e instanceof SyntaxError ? 'Sem conexão. Mostrando a última leitura.' : (e as Error).message
      next = { connected: false, calendars: [], events: [], ...known, ...base, error }
    }
    running.current = false
    setLoading(false)
    // saiu da conta enquanto buscava: não guarda nada
    if (state.current.user?.uid === user.uid) setCache(next)
  }, [])

  // ao sair da conta, apaga o que foi lido
  useEffect(() => {
    if (cloud.user === undefined) return
    setCache((c) => (c && c.uid !== cloud.user?.uid ? null : c))
  }, [cloud.user?.uid, cloud.user === null])

  useEffect(() => {
    writeCache(cache)
    setExternal(cache?.events ?? [])
  }, [cache])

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
    // `loading` na lista: uma agenda desmarcada durante outra leitura vale em seguida
  }, [cloud.user?.uid, skip, today, loading])

  // ---------- missões na agenda ----------

  const account = cache && cache.uid === cloud.user?.uid ? cache : null
  /** só escreve com os dados em dia com a nuvem e a agenda lida, para não planejar em cima de um compromisso */
  const ready = !!account?.connected && !account.error && account.skip === skip && !loading && !data.isDemo && cloud.status === 'salvo'
  const planned = useMemo(
    () => (ready ? calendarMissions({ ...data, events: [...data.events, ...account!.events] }, today) : []),
    [ready, data, account?.events, today],
  )
  const signature = `${cloud.user?.uid}|${today}|${JSON.stringify(planned)}`
  const sent = useRef('')
  const sending = useRef(false)
  const [tick, setTick] = useState(0)
  const [busy, setBusy] = useState(false)

  const send = async (create: boolean) => {
    if (sending.current) return
    sending.current = true
    setBusy(true)
    const body = await post('missions', { from: today, to: addDays(today, 6), timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, missions: planned, create }).finally(() => {
      sending.current = false
      setBusy(false)
    })
    if (!body.connected) return void refresh(true)
    if (body.removed) setMessage('A agenda Planner RPG foi apagada no Google, então parei de enviar as missões.')
    if (body.failed) setMessage('Algumas missões não foram para a agenda. Tento de novo depois.')
    else {
      sent.current = signature
      setMessage('')
    }
    setCache((c) => c && { ...c, missions: !!body.enabled, sent: body.enabled && !body.failed ? { at: Date.now(), count: planned.length } : c.sent })
  }

  // tenta de novo de tempos em tempos o que falhou
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 60_000)
    return () => clearInterval(id)
  }, [])

  // reenvia um pouco depois da última mudança no plano
  useEffect(() => {
    if (!ready || !account?.missions || signature === sent.current) return
    const id = setTimeout(() => act(() => send(false)), 4000)
    return () => clearTimeout(id)
  }, [ready, account?.missions, signature, tick])

  const act = async (run: () => Promise<void>) => {
    try {
      await run()
    } catch (e) {
      setMessage(e instanceof TypeError || e instanceof SyntaxError ? 'Sem conexão. Tente de novo.' : (e as Error).message)
    }
  }

  return {
    enabled: cloud.enabled,
    signedIn: !!cloud.user,
    loading,
    message,
    /** null enquanto ainda não perguntou ao servidor */
    account,
    /** dá para enviar as missões agora */
    ready,
    busy,
    refresh: () => refresh(true),
    connect: () => {
      setMessage('')
      return act(async () => location.assign((await post('connect', {})).url))
    },
    startMissions: () => {
      setMessage('')
      return act(() => send(true))
    },
    stopMissions: () =>
      act(async () => {
        await post('missions-off', {})
        sent.current = ''
        setMessage('')
        setCache((c) => c && { ...c, missions: false, sent: undefined })
      }),
    disconnect: () =>
      act(async () => {
        await post('disconnect', {})
        sent.current = ''
        setMessage('')
        setCache((c) => c && { ...c, connected: false, missions: false, sent: undefined, calendars: [], events: [], email: undefined })
      }),
  }
}

export type Calendar = ReturnType<typeof useCalendar>
