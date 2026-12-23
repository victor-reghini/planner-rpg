// Hábitos medidos pelos módulos: registrar no módulo conclui a missão sozinho.
import { addDays } from './dates'
import { REWARD_BY_DIFFICULTY } from './game'
import type { AppData, Completion, HabitKind, HabitLink, Task } from './types'

export const HABITS: Record<HabitKind, { name: string; unit: string; route: string; target: number; passive: boolean }> = {
  agua: { name: 'Beber água', unit: 'ml', route: 'nutricao', target: 2000, passive: true },
  refeicoes: { name: 'Registrar refeições', unit: 'refeições', route: 'nutricao', target: 3, passive: true },
  proteina: { name: 'Bater a proteína', unit: 'g', route: 'nutricao', target: 100, passive: true },
  sono: { name: 'Dormir bem', unit: 'h', route: 'corpo', target: 7, passive: true },
  gastos: { name: 'Anotar gastos', unit: 'lançamentos', route: 'financas', target: 1, passive: true },
  medidas: { name: 'Registrar medidas', unit: 'registro', route: 'corpo', target: 1, passive: true },
  treino: { name: 'Treinar', unit: 'min', route: 'treino', target: 30, passive: false },
  leitura: { name: 'Ler', unit: 'min', route: 'leituras', target: 20, passive: false },
  foco: { name: 'Focar (cronômetro)', unit: 'min', route: 'hoje', target: 25, passive: false },
}

/** hábito que acontece ao longo do dia e não ocupa um horário */
export const isPassive = (task: Task) => !!task.link && HABITS[task.link.kind].passive

export function habitAmount(data: AppData, link: HabitLink, date: string): number {
  switch (link.kind) {
    case 'agua':
      return data.metrics.find((m) => m.date === date)?.waterMl ?? 0
    case 'sono':
      return data.metrics.find((m) => m.date === date)?.sleepHours ?? 0
    case 'treino':
      return data.workouts
        .filter((w) => w.date === date && (!link.modality || w.modality === link.modality))
        .reduce((s, w) => s + w.minutes, 0)
    case 'leitura':
      return data.readings.filter((r) => r.date === date).reduce((s, r) => s + r.minutes, 0)
    case 'refeicoes':
      return new Set(data.meals.filter((m) => m.date === date).map((m) => m.meal)).size
    case 'proteina':
      return Math.round(data.meals.filter((m) => m.date === date).reduce((s, m) => s + m.protein, 0))
    case 'gastos':
      return data.transactions.filter((t) => t.date === date && t.amount < 0).length
    case 'foco':
      return data.focus.filter((f) => f.date === date).reduce((s, f) => s + f.minutes, 0)
    case 'medidas':
      return data.body.filter((b) => b.date === date).length
  }
}

/** Cria ou remove conclusões automáticas dos últimos 7 dias. Devolve o mesmo objeto se nada mudou. */
export function syncHabits(data: AppData, today: string): AppData {
  const linked = data.tasks.filter((t) => t.link)
  if (!linked.length) return data
  let completions: Completion[] = data.completions
  for (let i = 6; i >= 0; i--) {
    const date = addDays(today, -i)
    for (const task of linked) {
      if (task.createdAt > date) continue
      const met = habitAmount(data, task.link!, date) >= task.link!.target
      const existing = completions.find((c) => c.taskId === task.id && c.date === date)
      if (met && !existing)
        completions = [
          ...completions,
          { id: `auto-${task.id}-${date}`, taskId: task.id, title: task.title, area: task.area, date, minutes: task.minutes, auto: true, ...REWARD_BY_DIFFICULTY[task.difficulty] },
        ]
      else if (!met && existing?.auto) completions = completions.filter((c) => c !== existing)
    }
  }
  return completions === data.completions ? data : { ...data, completions }
}
