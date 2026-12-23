import type { Exercise, Modality, Routine, Workout } from './types'

export const MODALITIES: Record<Modality, { name: string; distance: boolean }> = {
  musculacao: { name: 'Musculação', distance: false },
  corrida: { name: 'Corrida', distance: true },
  caminhada: { name: 'Caminhada', distance: true },
  ciclismo: { name: 'Ciclismo', distance: true },
  natacao: { name: 'Natação', distance: true },
  funcional: { name: 'Funcional / HIIT', distance: false },
  yoga: { name: 'Yoga / Pilates', distance: false },
  mobilidade: { name: 'Mobilidade', distance: false },
  luta: { name: 'Luta', distance: false },
  esporte: { name: 'Esporte', distance: false },
  danca: { name: 'Dança', distance: false },
}

export const EXERCISES: Record<string, string[]> = {
  Peito: ['Supino reto', 'Supino inclinado com halteres', 'Crucifixo', 'Crossover', 'Flexão de braço'],
  Costas: ['Puxada frontal', 'Remada curvada', 'Remada baixa', 'Remada unilateral', 'Barra fixa'],
  Pernas: ['Agachamento livre', 'Leg press', 'Cadeira extensora', 'Mesa flexora', 'Levantamento terra', 'Afundo', 'Elevação pélvica', 'Panturrilha em pé'],
  Ombros: ['Desenvolvimento com halteres', 'Elevação lateral', 'Elevação frontal', 'Face pull'],
  Braços: ['Rosca direta', 'Rosca martelo', 'Tríceps corda', 'Tríceps testa'],
  Core: ['Prancha', 'Abdominal supra', 'Elevação de pernas'],
}

const ex = (name: string, sets = 3, reps = 10) => ({ name, sets, reps, load: 0 })

export const ROUTINE_TEMPLATES: Routine[] = [
  { id: 'tpl-a', name: 'Treino A: peito e tríceps', modality: 'musculacao', exercises: [ex('Supino reto', 4), ex('Supino inclinado com halteres'), ex('Crucifixo', 3, 12), ex('Tríceps corda', 3, 12), ex('Tríceps testa')] },
  { id: 'tpl-b', name: 'Treino B: costas e bíceps', modality: 'musculacao', exercises: [ex('Puxada frontal', 4), ex('Remada curvada'), ex('Remada baixa', 3, 12), ex('Rosca direta'), ex('Rosca martelo', 3, 12)] },
  { id: 'tpl-c', name: 'Treino C: pernas e ombros', modality: 'musculacao', exercises: [ex('Agachamento livre', 4, 8), ex('Leg press', 3, 12), ex('Mesa flexora', 3, 12), ex('Desenvolvimento com halteres'), ex('Elevação lateral', 3, 15)] },
  { id: 'tpl-full', name: 'Corpo todo (iniciante)', modality: 'musculacao', exercises: [ex('Agachamento livre'), ex('Supino reto'), ex('Puxada frontal'), ex('Desenvolvimento com halteres'), ex('Prancha', 3, 1)] },
  { id: 'tpl-easy', name: 'Corrida leve', modality: 'corrida', notes: '30 min em ritmo de conversa.', exercises: [] },
  { id: 'tpl-int', name: 'Intervalado 6×400 m', modality: 'corrida', notes: '10 min de aquecimento, 6 tiros de 400 m com 90 s de descanso, 5 min soltos.', exercises: [] },
  { id: 'tpl-long', name: 'Longão', modality: 'corrida', notes: 'Distância maior que o habitual, ritmo confortável.', exercises: [] },
  { id: 'tpl-hiit', name: 'HIIT 20 min', modality: 'funcional', notes: '40 s de esforço e 20 s de pausa.', exercises: [ex('Flexão de braço', 4, 12), ex('Afundo', 4, 12), ex('Abdominal supra', 4, 15)] },
  { id: 'tpl-yoga', name: 'Yoga 30 min', modality: 'yoga', exercises: [] },
]

/** 'Supino reto 4x10 40kg' → exercício da ficha */
export function parseRoutineLines(text: string): Routine['exercises'] {
  return text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line) => {
      const m = line.match(/^(.*?)\s+(\d+)\s*[x×]\s*(\d+)(?:\s+([\d.,]+)\s*(?:kg)?)?$/i)
      if (!m) return { name: line, sets: 3, reps: 10, load: 0 }
      return { name: m[1]!, sets: Math.min(20, Number(m[2])), reps: Number(m[3]), load: Number((m[4] ?? '0').replace(',', '.')) }
    })
}

export const routineToText = (r: Routine) =>
  r.exercises.map((e) => `${e.name} ${e.sets}x${e.reps}${e.load ? ` ${e.load}kg` : ''}`).join('\n')

export const lastExercise = (workouts: Workout[], name: string): Exercise | undefined =>
  [...workouts]
    .sort((a, b) => b.date.localeCompare(a.date))
    .flatMap((w) => w.exercises ?? [])
    .find((e) => e.name === name)

/** séries já preenchidas com a carga usada da última vez */
export function exerciseFromRoutine(workouts: Workout[], item: Routine['exercises'][number]): Exercise {
  const last = lastExercise(workouts, item.name)
  return {
    name: item.name,
    sets: Array.from({ length: item.sets }, (_, i) => ({
      reps: item.reps,
      load: last?.sets[Math.min(i, last.sets.length - 1)]?.load ?? item.load,
      done: false,
    })),
  }
}

/** carga máxima estimada para 1 repetição (fórmula de Epley) */
export const oneRepMax = (load: number, reps: number) => (reps <= 1 ? load : load * (1 + reps / 30))

export const volume = (w: Workout) =>
  (w.exercises ?? []).reduce((s, e) => s + e.sets.reduce((t, x) => t + x.reps * x.load, 0), 0)

export const pace = (minutes: number, km: number) => {
  const sec = Math.round((minutes * 60) / km)
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')} /km`
}

export function records(workouts: Workout[]) {
  const lifts = new Map<string, { load: number; rm: number }>()
  for (const w of workouts)
    for (const e of w.exercises ?? [])
      for (const s of e.sets) {
        if (!s.load) continue
        const cur = lifts.get(e.name) ?? { load: 0, rm: 0 }
        lifts.set(e.name, { load: Math.max(cur.load, s.load), rm: Math.max(cur.rm, oneRepMax(s.load, s.reps)) })
      }
  const runs = workouts.filter((w) => w.modality === 'corrida' && w.distanceKm)
  return {
    lifts: [...lifts].sort((a, b) => b[1].rm - a[1].rm),
    longestRun: Math.max(0, ...runs.map((r) => r.distanceKm!)),
    bestPace: runs.filter((r) => r.distanceKm! >= 1).sort((a, b) => a.minutes / a.distanceKm! - b.minutes / b.distanceKm!)[0],
  }
}
