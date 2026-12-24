import { useCallback, useEffect, useMemo, useState } from 'react'
import { toKey } from '../domain/dates'
import { REWARD_BY_DIFFICULTY } from '../domain/game'
import { syncHabits } from '../domain/habits'
import { demoData } from '../domain/seed'
import type { AppData, CalEvent, Task } from '../domain/types'
import { localRepository, STORAGE_KEY } from './storage'

export const makeId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36)

/** vira o dia sozinho quando o app fica aberto */
function useToday() {
  const [today, setToday] = useState(() => toKey(new Date()))
  useEffect(() => {
    const tick = () => setToday(toKey(new Date()))
    const id = setInterval(tick, 60_000)
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [])
  return today
}

export function useStore() {
  const today = useToday()
  const [data, setData] = useState<AppData>(() => {
    const now = toKey(new Date())
    return syncHabits(localRepository.load() ?? demoData(now), now)
  })
  const [saved, setSaved] = useState(true)
  /** compromissos de agendas externas: ficam fora dos dados salvos e da nuvem */
  const [external, setExternal] = useState<CalEvent[]>([])
  const planData = useMemo(() => (external.length ? { ...data, events: [...data.events, ...external] } : data), [data, external])

  useEffect(() => setSaved(localRepository.save(data)), [data])

  // outra aba aberta mudou os dados: acompanha, para uma não desfazer a outra
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      const next = e.key === STORAGE_KEY ? localRepository.load() : null
      if (next) setData((d) => (JSON.stringify(d) === JSON.stringify(next) ? d : next))
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  // toda mudança passa pela conferência dos hábitos ligados a módulos
  const update = useCallback((fn: (d: AppData) => AppData) => setData((d) => syncHabits(fn(d), today)), [today])

  const toggleMission = useCallback(
    (task: Task) =>
      update((d) => {
        const existing = d.completions.find((c) => c.taskId === task.id && c.date === today)
        if (existing) return { ...d, completions: d.completions.filter((c) => c !== existing) }
        const completion = {
          id: makeId(),
          taskId: task.id,
          title: task.title,
          area: task.area,
          date: today,
          minutes: task.minutes,
          ...REWARD_BY_DIFFICULTY[task.difficulty],
        }
        return { ...d, completions: [...d.completions, completion] }
      }),
    [today, update],
  )

  return { data, planData, setExternal, today, saved, update, toggleMission }
}

export type Store = ReturnType<typeof useStore>
