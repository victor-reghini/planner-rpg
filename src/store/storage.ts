// Camada de persistência. Hoje é o localStorage; o módulo de contas troca por uma API (Neon).
import { emptyData } from '../domain/seed'
import type { AppData } from '../domain/types'

export interface Repository {
  load(): AppData | null
  save(data: AppData): boolean
}

const KEY = 'planner-rpg:v1'

export function parseBackup(text: string): AppData {
  const raw = JSON.parse(text) as Partial<AppData>
  if (raw?.version !== 1 || !Array.isArray(raw.tasks) || !Array.isArray(raw.completions))
    throw new Error('Este texto não é um backup do Planner RPG.')
  const base = emptyData()
  return { ...base, ...raw, settings: { ...base.settings, ...raw.settings } } as AppData
}

export const localRepository: Repository = {
  load() {
    try {
      const text = localStorage.getItem(KEY)
      return text ? parseBackup(text) : null
    } catch {
      return null
    }
  },
  save(data) {
    try {
      localStorage.setItem(KEY, JSON.stringify(data))
      return true
    } catch {
      return false
    }
  },
}
