// Cópia local (localStorage). Com login, src/cloud/sync.ts a mantém igual à da nuvem.
import { emptyData } from '../domain/seed'
import type { AppData } from '../domain/types'

export interface Repository {
  load(): AppData | null
  save(data: AppData): boolean
  /** a última gravação falhou (armazenamento cheio ou bloqueado) */
  failed?: boolean
}

export const STORAGE_KEY = 'planner-rpg:v1'

export function parseBackup(text: string): AppData {
  const raw = JSON.parse(text) as Partial<AppData>
  if (raw?.version !== 1 || !Array.isArray(raw.tasks) || !Array.isArray(raw.completions))
    throw new Error('Este texto não é um backup do Planner RPG.')
  const base = emptyData()
  const data = { ...base, ...raw, settings: { ...base.settings, ...raw.settings } } as AppData & { calendars?: unknown }
  delete data.calendars // endereços iCal da versão 0.5: a agenda agora conecta pela conta Google
  return data
}

export const localRepository: Repository = {
  load() {
    try {
      const text = localStorage.getItem(STORAGE_KEY)
      if (!text) return null
      const data = parseBackup(text)
      // exemplo da versão anterior e intocado: recria para mostrar os módulos novos
      const untouched = data.isDemo && !JSON.parse(text).books && data.tasks.every((t) => /^t[1-7]$/.test(t.id))
      return untouched ? null : data
    } catch {
      return null
    }
  },
  save(data) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data))
      this.failed = false
      return true
    } catch {
      this.failed = true
      return false
    }
  },
}
