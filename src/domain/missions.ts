// As missões planejadas, no formato que vai para a agenda.
import { areaById } from './areas'
import { formatDuration } from './dates'
import { planAhead } from './engine'
import { REWARD_BY_DIFFICULTY } from './game'
import type { AppData } from './types'

export interface CalendarMission {
  taskId: string
  date: string
  start: string
  end: string
  title: string
  done: boolean
  details: string
}

/** só as que têm horário: hábitos do dia e missões bônus ficam fora */
export function calendarMissions(data: AppData, from: string, days = 7): CalendarMission[] {
  return planAhead(data, from, days).flatMap((plan) =>
    plan.missions
      .filter((m) => m.start)
      .map(({ task, start, end, done, reason }) => ({
        taskId: task.id,
        date: plan.date,
        start,
        end,
        title: task.title.slice(0, 300),
        done,
        details: `Missão do Planner RPG · ${areaById(task.area).name} · ${formatDuration(task.minutes)} · +${REWARD_BY_DIFFICULTY[task.difficulty].xp} XP\n${reason}`.slice(0, 500),
      })),
  )
}
