// Sincroniza o documento local com a nuvem. Nunca descarta mudanças sem perguntar.
import { emptyData } from '../domain/seed'
import type { AppData } from '../domain/types'
import { parseBackup } from '../store/storage'
import { COLLECTIONS, rowId, rowsOf } from './rows'

export interface Meta {
  uid: string
  revision: number
  /** resumo dos dados na última sincronização: se mudou, há algo a enviar */
  hash: string
}

export interface Remote {
  revision: number
  data: AppData | null
}

export interface Api {
  /** só a revisão, sem baixar os dados */
  head(): Promise<number>
  get(): Promise<Remote>
  put(revision: number, data: AppData): Promise<{ revision: number } | 'conflict'>
}

export interface Local {
  data(): AppData
  apply(data: AppData): void
  meta(): Meta | null
  setMeta(meta: Meta | null): void
}

export type Status = 'sincronizando' | 'salvo' | 'offline' | 'erro' | 'conflito'

/** mensagem pronta para a tela; outros erros são tratados como falta de rede */
export class ApiError extends Error {}

/** JSON com chaves em ordem: o banco não preserva a ordem original */
export const stable = (value: unknown): string =>
  JSON.stringify(value, (_, v) =>
    v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v,
  )

/** campos criados depois da sincronização: vazios, não contam como mudança em quem já tinha os dados */
const ADDED_LATER = ['skippedCalendars', 'accounts'] as const

export function hash(data: AppData): string {
  let h = 0x811c9dc5
  const copy: Partial<AppData> = { ...data }
  for (const key of ADDED_LATER) if (!copy[key]?.length) delete copy[key]
  const text = stable(copy)
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193)
  return `${text.length}:${(h >>> 0).toString(36)}`
}

/** o banco devolve as listas na ordem de criação, que pode não ser a do aparelho */
const same = (a: AppData, b: AppData) => {
  const sorted = (data: AppData) =>
    stable({ ...data, ...Object.fromEntries(COLLECTIONS.map((c) => [c, [...rowsOf(data, c)].sort((x, y) => (rowId(c, x) < rowId(c, y) ? -1 : 1))])) })
  return sorted(a) === sorted(b)
}

export function createSync(uid: string, api: Api, local: Local, onStatus: (status: Status, message?: string) => void) {
  let queue: Promise<void> = Promise.resolve()
  let conflict = false
  let closed = false

  const mine = () => {
    const meta = local.meta()
    return meta?.uid === uid ? meta : null
  }
  const pending = () => {
    const meta = mine()
    return !meta || meta.hash !== hash(local.data())
  }

  const pull = (cloud: AppData, revision: number) => {
    local.apply(cloud)
    local.setMeta({ uid, revision, hash: hash(cloud) })
    return 'salvo' as const
  }

  const push = async (revision: number): Promise<Status | 'retry'> => {
    const data = local.data()
    const sent = hash(data)
    const result = await api.put(revision, data)
    if (closed) return 'salvo'
    if (result === 'conflict') return 'retry'
    local.setMeta({ uid, revision: result.revision, hash: sent })
    return 'salvo'
  }

  const step = async (check: boolean): Promise<Status | 'retry'> => {
    const known = mine()
    // os dados de exemplo nunca sobem: seguem pelo caminho que baixa os da conta
    if (known && !local.data().isDemo) {
      if (!check) {
        if (conflict) return 'conflito'
        return pending() ? push(known.revision) : 'salvo'
      }
      // nada mudou na nuvem: não precisa baixar o histórico inteiro de novo
      if ((await api.head()) === known.revision) return closed ? 'salvo' : pending() ? push(known.revision) : 'salvo'
    }
    const remote = await api.get()
    if (closed) return 'salvo'
    const data = local.data()
    const meta = local.meta()
    const otherAccount = !!meta && meta.uid !== uid

    if (!remote.data) {
      if (otherAccount) return 'conflito'
      // os dados de exemplo nunca sobem para a conta
      if (data.isDemo) local.apply(emptyData())
      return push(remote.revision)
    }
    const cloud = parseBackup(JSON.stringify(remote.data))
    if (same(cloud, data)) return pull(cloud, remote.revision)
    if (known && data.isDemo) return pull(cloud, remote.revision)
    if (known) {
      if (remote.revision === known.revision) return pending() ? push(known.revision) : 'salvo'
      return pending() ? 'conflito' : pull(cloud, remote.revision)
    }
    if (!otherAccount && (data.isDemo || stable(data) === stable(emptyData()))) return pull(cloud, remote.revision)
    return 'conflito'
  }

  const run = (task: () => Promise<Status>) => {
    queue = queue.then(async () => {
      if (closed) return
      try {
        const status = await task()
        conflict = status === 'conflito'
        if (!closed) onStatus(status)
      } catch (error) {
        if (!closed) error instanceof ApiError ? onStatus('erro', error.message) : onStatus('offline')
      }
    })
    return queue
  }

  return {
    pending,
    close: () => void (closed = true),
    /** check: perguntar à nuvem se outro aparelho mudou algo */
    sync: (check: boolean) =>
      run(async () => {
        if (check || pending()) onStatus(conflict ? 'conflito' : 'sincronizando')
        let status = await step(check)
        for (let i = 0; status === 'retry' && i < 2; i++) status = await step(true)
        return status === 'retry' ? 'offline' : status
      }),
    resolve: (keep: 'nuvem' | 'aparelho') =>
      run(async () => {
        onStatus('sincronizando')
        const remote = await api.get()
        if (closed) return 'salvo'
        if (keep === 'nuvem' && remote.data) return pull(parseBackup(JSON.stringify(remote.data)), remote.revision)
        if (keep === 'nuvem') local.apply(emptyData())
        const status = await push(remote.revision)
        return status === 'retry' ? 'conflito' : status
      }),
  }
}

export type Sync = ReturnType<typeof createSync>
