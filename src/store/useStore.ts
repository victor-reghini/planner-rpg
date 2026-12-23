import { useCallback, useEffect, useState } from 'react'
import { toKey } from '../domain/dates'
import { REWARD_BY_DIFFICULTY } from '../domain/game'
import { demoData } from '../domain/seed'
import type { AppData, Task } from '../domain/types'
import { localRepository } from './storage'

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
  const [data, setData] = useState<AppData>(() => localRepository.load() ?? demoData(toKey(new Date())))
  const [saved, setSaved] = useState(true)

  useEffect(() => setSaved(localRepository.save(data)), [data])

  const update = useCallback((fn: (d: AppData) => AppData) => setData(fn), [])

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

  return { data, today, saved, update, toggleMission }
}

export type Store = ReturnType<typeof useStore>
