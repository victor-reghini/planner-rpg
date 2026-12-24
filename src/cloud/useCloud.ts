import { useCallback, useEffect, useRef, useState } from 'react'
import { syncHabits } from '../domain/habits'
import { emptyData } from '../domain/seed'
import type { AppData } from '../domain/types'
import type { Store } from '../store/useStore'
import { localRepository } from '../store/storage'
import { firebaseConfig } from './config'
import type { Auth, CloudUser } from './firebaseAuth'
import { httpApi, type BaselineStore } from './httpApi'
import { createSync, type Meta, type Status, type Sync } from './sync'

const META = 'planner-rpg:sync'
const ROWS = 'planner-rpg:rows'

const baselines: BaselineStore = {
  load() {
    try {
      return JSON.parse(localStorage.getItem(ROWS) ?? 'null')
    } catch {
      return null
    }
  },
  save(baseline) {
    try {
      localStorage.setItem(ROWS, JSON.stringify(baseline))
    } catch {
      // sem espaço: fica só na memória, e a próxima abertura baixa de novo
      localStorage.removeItem(ROWS)
    }
  },
}

const readMeta = (): Meta | null => {
  try {
    return JSON.parse(localStorage.getItem(META) ?? 'null') as Meta | null
  } catch {
    return null
  }
}
const writeMeta = (meta: Meta | null) => {
  try {
    // se a cópia local não foi gravada, a marca mentiria e a próxima abertura enviaria dados velhos por cima
    meta && !localRepository.failed ? localStorage.setItem(META, JSON.stringify(meta)) : localStorage.removeItem(META)
  } catch {
    // sem armazenamento: a próxima abertura volta a perguntar à nuvem
  }
}

export function useCloud({ data, today, update }: Store) {
  const enabled = !!firebaseConfig
  /** undefined enquanto o Firebase carrega */
  const [user, setUser] = useState<CloudUser | null | undefined>(enabled ? undefined : null)
  const [state, setState] = useState<{ status: Status; message?: string }>({ status: 'sincronizando' })
  const [error, setError] = useState('')
  const auth = useRef<Auth | null>(null)
  const sync = useRef<Sync | null>(null)
  const latest = useRef(data)
  latest.current = data

  const replace = useCallback(
    (next: AppData) => {
      latest.current = syncHabits(next, today)
      // grava na hora: os dados e a marca de sincronização não podem ficar descasados
      localRepository.save(latest.current)
      update(() => next)
    },
    [today, update],
  )
  const replaceRef = useRef(replace)
  replaceRef.current = replace

  useEffect(() => {
    if (!firebaseConfig) return
    let stop = () => {}
    let cancelled = false
    import('./firebaseAuth').then(({ createAuth }) => {
      if (cancelled) return
      auth.current = createAuth(firebaseConfig!)
      stop = auth.current.onChange(setUser)
    }).catch(() => {
      setError('Não consegui carregar o login. Verifique a conexão e reabra o app.')
      setUser(null)
    })
    return () => {
      cancelled = true
      stop()
    }
  }, [])

  useEffect(() => {
    if (!user) return
    const current = createSync(
      user.uid,
      httpApi(user.uid, () => user.token(), baselines),
      { data: () => latest.current, apply: (d) => replaceRef.current(d), meta: readMeta, setMeta: writeMeta },
      (status, message) => setState({ status, message }),
    )
    sync.current = current
    current.sync(true)
    const check = () => document.visibilityState === 'visible' && current.sync(true)
    document.addEventListener('visibilitychange', check)
    window.addEventListener('online', check)
    return () => {
      current.close()
      document.removeEventListener('visibilitychange', check)
      window.removeEventListener('online', check)
    }
  }, [user?.uid])

  // envia um pouco depois da última mudança
  useEffect(() => {
    const id = setTimeout(() => sync.current?.sync(false), 1500)
    return () => clearTimeout(id)
  }, [data])

  const signIn = () => {
    setError('')
    auth.current?.signIn().catch((e: { code?: string }) => {
      if (e.code === 'auth/popup-closed-by-user' || e.code === 'auth/cancelled-popup-request') return
      setError(
        e.code === 'auth/popup-blocked' ? 'O navegador bloqueou a janela de login. Libere pop-ups para este site.'
        : e.code === 'auth/unauthorized-domain' ? 'Este endereço não está autorizado no Firebase.'
        : e.code === 'auth/operation-not-allowed' ? 'O login com Google não está ativado no Firebase.'
        : `Não foi possível entrar (${e.code ?? 'erro desconhecido'}).`,
      )
    })
  }

  /** devolve false se ainda há mudanças que não chegaram à nuvem */
  const signOut = async (force: boolean) => {
    if (!force) {
      await sync.current?.sync(false)
      if (sync.current?.pending()) return false
    }
    sync.current?.close()
    sync.current = null
    await auth.current?.signOut()
    writeMeta(null)
    localStorage.removeItem(ROWS)
    replace(emptyData())
    return true
  }

  return {
    enabled,
    user,
    status: state.status,
    message: state.message,
    error,
    signIn,
    signOut,
    resolve: (keep: 'nuvem' | 'aparelho') => sync.current?.resolve(keep),
  }
}

export type Cloud = ReturnType<typeof useCloud>
