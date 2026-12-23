import { addDays } from './dates'
import type { AppData, AreaId, Challenge, Completion, Difficulty } from './types'

export const REWARD_BY_DIFFICULTY: Record<Difficulty, { xp: number; coins: number }> = {
  facil: { xp: 10, coins: 5 },
  media: { xp: 20, coins: 10 },
  dificil: { xp: 35, coins: 18 },
}

export interface Level {
  level: number
  into: number
  needed: number
}

/** cada nível custa `step` XP a mais que o anterior */
export function levelFor(xp: number, base = 100, step = 50): Level {
  let level = 1
  let rest = xp
  let needed = base
  while (rest >= needed) {
    rest -= needed
    level++
    needed += step
  }
  return { level, into: rest, needed }
}

export const rankTitle = (level: number): string =>
  level >= 20 ? 'Lenda' : level >= 12 ? 'Mestre' : level >= 7 ? 'Veterano' : level >= 3 ? 'Aventureiro' : 'Aprendiz'

export const totalXp = (c: Completion[]) => c.reduce((s, x) => s + x.xp, 0)
export const areaXp = (c: Completion[], area: AreaId) => totalXp(c.filter((x) => x.area === area))

/** dias desde o início em que todas as tarefas do desafio foram concluídas */
export function challengeDays(data: AppData, challenge: Challenge, today: string): string[] {
  if (!challenge.taskIds.length) return []
  const done = new Set(data.completions.map((c) => `${c.taskId}|${c.date}`))
  const out: string[] = []
  for (let d = challenge.start; d <= today && out.length < challenge.days; d = addDays(d, 1))
    if (challenge.taskIds.every((id) => done.has(`${id}|${d}`))) out.push(d)
  return out
}

export const challengeBonus = (c: Challenge) => c.days * 3

export const coinBalance = (data: AppData, today: string) =>
  data.completions.reduce((s, c) => s + c.coins, 0) +
  data.challenges.filter((c) => challengeDays(data, c, today).length >= c.days).reduce((s, c) => s + challengeBonus(c), 0) -
  data.purchases.reduce((s, p) => s + p.cost, 0)

/** 0 a 10 por área, pela constância nos últimos 30 dias (12 missões = nota máxima) */
export function balance(completions: Completion[], areas: AreaId[], today: string) {
  const since = addDays(today, -29)
  const scores = areas.map((area) => ({
    area,
    score: Math.min(10, (completions.filter((c) => c.area === area && c.date >= since).length / 12) * 10),
  }))
  return { scores, average: scores.reduce((s, x) => s + x.score, 0) / scores.length }
}

/** dias seguidos com ao menos uma missão; o dia de hoje ainda em aberto não quebra a sequência */
export function streak(completions: Completion[], today: string): number {
  const days = new Set(completions.map((c) => c.date))
  let cursor = days.has(today) ? today : addDays(today, -1)
  let n = 0
  while (days.has(cursor)) {
    n++
    cursor = addDays(cursor, -1)
  }
  return n
}

export function achievements(data: AppData, today: string) {
  const c = data.completions
  const perArea = (area: AreaId) => c.filter((x) => x.area === area).length
  const areasTouched = new Set(c.map((x) => x.area)).size
  return [
    { title: 'Primeiro passo', desc: 'Conclua a primeira missão', have: c.length, need: 1 },
    { title: 'Chama acesa', desc: '7 dias seguidos', have: streak(c, today), need: 7 },
    { title: 'Equilíbrio', desc: 'Missões nas 5 áreas', have: areasTouched, need: 5 },
    { title: 'Estudioso', desc: '25 missões de estudo', have: perArea('estudos'), need: 25 },
    { title: 'Corpo em dia', desc: '20 missões físicas', have: perArea('fisico'), need: 20 },
    { title: 'Aventureiro', desc: 'Chegue ao nível 3', have: levelFor(totalXp(c)).level, need: 3 },
  ]
}
