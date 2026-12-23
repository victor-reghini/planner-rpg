import { addDays } from './dates'
import type { AppData, AreaId, Completion, Difficulty } from './types'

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

export const coinBalance = (data: AppData) =>
  data.completions.reduce((s, c) => s + c.coins, 0) - data.purchases.reduce((s, p) => s + p.cost, 0)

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
