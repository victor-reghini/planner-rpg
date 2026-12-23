// Ponte com o Claude enquanto não existe conector: o app gera o pedido, o Claude
// devolve um JSON e o app valida e mescla. O mesmo formato servirá ao futuro servidor MCP.
import { AREAS } from './areas'
import { MEALS } from './nutrition'
import { MODALITIES } from './training'
import type { AppData, AreaId, Body, Difficulty, MealEntry, MealKind, Metric, Modality, Task, Transaction, Workout } from './types'

export interface ImportResult {
  metrics: Metric[]
  transactions: Omit<Transaction, 'id'>[]
  tasks: Omit<Task, 'id' | 'createdAt'>[]
  workouts: Omit<Workout, 'id'>[]
  meals: Omit<MealEntry, 'id'>[]
  body: Body[]
  warnings: string[]
}

export function buildPrompt(today: string): string {
  return `Você está me ajudando a alimentar meu Planner RPG. Hoje é ${today}.
Vou anexar prints, extratos ou fotos (saúde, tempo de tela, gastos) ou descrever o que fiz.
Extraia somente o que estiver nos anexos ou no meu texto. Não invente valores.
A única exceção: nas refeições, se eu mandar foto ou descrição, estime porções e macros.
Responda apenas com um bloco JSON neste formato, omitindo o que não tiver:

{
  "tipo": "planner-rpg",
  "metricas": [{ "data": "AAAA-MM-DD", "sono_horas": 7.5, "passos": 8000, "tela_min": 210, "agua_ml": 1500 }],
  "treinos": [{ "data": "AAAA-MM-DD", "modalidade": "corrida", "titulo": "Corrida no parque", "minutos": 32, "km": 5.1 }],
  "refeicoes": [{ "data": "AAAA-MM-DD", "refeicao": "almoco", "nome": "Arroz e frango", "gramas": 350, "kcal": 520, "proteina": 42, "carbo": 60, "gordura": 10 }],
  "medidas": [{ "data": "AAAA-MM-DD", "peso": 80.5, "gordura": 20.1, "cintura": 88 }],
  "transacoes": [{ "data": "AAAA-MM-DD", "valor": -42.9, "categoria": "alimentação", "descricao": "almoço" }],
  "tarefas": [{ "titulo": "Revisar capítulo 3", "area": "estudos", "minutos": 30, "dificuldade": "media", "prazo": "AAAA-MM-DD" }]
}

Regras: despesas têm valor negativo; "area" é uma de ${AREAS.map((a) => a.id).join(', ')}; "dificuldade" é facil, media ou dificil;
"modalidade" é uma de ${Object.keys(MODALITIES).join(', ')}; "refeicao" é uma de ${Object.keys(MEALS).join(', ')}.`
}

const isDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)
const num = (v: unknown, max: number): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max ? v : undefined
const list = (v: unknown): Record<string, unknown>[] =>
  Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object') : []

export function parseImport(text: string): ImportResult {
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start < 0 || end < start) throw new Error('Não encontrei um JSON. Cole a resposta inteira do Claude.')
  let raw: Record<string, unknown>
  try {
    raw = JSON.parse(text.slice(start, end + 1))
  } catch {
    throw new Error('O JSON está incompleto ou com erro. Peça ao Claude para reenviar o bloco.')
  }
  if (raw.tipo !== 'planner-rpg') throw new Error('Este JSON não é do Planner RPG: falta "tipo": "planner-rpg".')

  const warnings: string[] = []
  const metrics: Metric[] = []
  for (const m of list(raw.metricas)) {
    if (!isDate(m.data)) {
      warnings.push('Métrica ignorada: data inválida')
      continue
    }
    const metric: Metric = { date: m.data }
    const fields = [
      ['sono_horas', 'sleepHours', 24],
      ['passos', 'steps', 200_000],
      ['treino_min', 'workoutMinutes', 1440],
      ['tela_min', 'screenMinutes', 1440],
      ['agua_ml', 'waterMl', 20_000],
    ] as const
    for (const [from, to, max] of fields) {
      if (m[from] === undefined) continue
      const v = num(m[from], max)
      if (v === undefined) warnings.push(`${from} ignorado em ${m.data}: valor inválido`)
      else metric[to] = v
    }
    metrics.push(metric)
  }

  const transactions: ImportResult['transactions'] = []
  for (const t of list(raw.transacoes)) {
    if (!isDate(t.data) || typeof t.valor !== 'number' || !Number.isFinite(t.valor)) {
      warnings.push('Transação ignorada: data ou valor inválido')
      continue
    }
    transactions.push({
      date: t.data,
      amount: t.valor,
      category: String(t.categoria ?? 'outros').toLowerCase(),
      description: String(t.descricao ?? ''),
    })
  }

  const tasks: ImportResult['tasks'] = []
  for (const t of list(raw.tarefas)) {
    const area = AREAS.find((a) => a.id === t.area)?.id as AreaId | undefined
    const title = typeof t.titulo === 'string' ? t.titulo.trim() : ''
    if (!area || !title) {
      warnings.push('Tarefa ignorada: falta título ou área válida')
      continue
    }
    const difficulty: Difficulty = t.dificuldade === 'facil' || t.dificuldade === 'dificil' ? t.dificuldade : 'media'
    tasks.push({
      title,
      area,
      minutes: num(t.minutos, 600) || 30,
      difficulty,
      priority: 2,
      period: 'qualquer',
      recurrence: { kind: 'unica', due: isDate(t.prazo) ? t.prazo : undefined },
    })
  }

  const workouts: ImportResult['workouts'] = []
  for (const w of list(raw.treinos)) {
    const minutes = num(w.minutos, 1440)
    const modality = String(w.modalidade) as Modality
    if (!isDate(w.data) || !minutes || !(modality in MODALITIES)) {
      warnings.push('Treino ignorado: data, modalidade ou minutos inválidos')
      continue
    }
    workouts.push({ date: w.data, modality, minutes, title: String(w.titulo ?? MODALITIES[modality].name), distanceKm: num(w.km, 1000) || undefined })
  }

  const meals: ImportResult['meals'] = []
  for (const m of list(raw.refeicoes)) {
    const kcal = num(m.kcal, 10_000)
    const meal = String(m.refeicao) as MealKind
    if (!isDate(m.data) || kcal === undefined || !(meal in MEALS)) {
      warnings.push('Refeição ignorada: data, tipo ou calorias inválidos')
      continue
    }
    meals.push({
      date: m.data, meal, kcal, name: String(m.nome ?? MEALS[meal]), grams: num(m.gramas, 10_000) ?? 0,
      protein: num(m.proteina, 1000) ?? 0, carbs: num(m.carbo, 2000) ?? 0, fat: num(m.gordura, 1000) ?? 0,
    })
  }

  const body: Body[] = []
  for (const m of list(raw.medidas)) {
    const entry: Body = { date: '' }
    const fields = [['peso', 'weight'], ['gordura', 'bodyFat'], ['pescoco', 'neck'], ['peito', 'chest'], ['cintura', 'waist'], ['quadril', 'hip'], ['braco', 'arm'], ['coxa', 'thigh']] as const
    for (const [from, to] of fields) {
      const v = num(m[from], 500)
      if (v) entry[to] = v
    }
    if (!isDate(m.data) || Object.keys(entry).length === 1) warnings.push('Medida ignorada: data ou valores inválidos')
    else body.push({ ...entry, date: m.data })
  }

  return { metrics, transactions, tasks, workouts, meals, body, warnings }
}

const txKey = (t: Omit<Transaction, 'id'>) => `${t.date}|${t.amount}|${t.description}`

/** Reimportar o mesmo bloco não duplica nada. */
export function applyImport(data: AppData, result: ImportResult, today: string, makeId: () => string): AppData {
  const metrics = new Map(data.metrics.map((m) => [m.date, m]))
  for (const m of result.metrics) metrics.set(m.date, { ...metrics.get(m.date), ...m })

  const seenTx = new Set(data.transactions.map(txKey))
  const newTx = result.transactions.filter((t) => !seenTx.has(txKey(t))).map((t) => ({ ...t, id: makeId() }))

  const seenTasks = new Set(data.tasks.map((t) => t.title.toLowerCase()))
  const newTasks = result.tasks
    .filter((t) => !seenTasks.has(t.title.toLowerCase()))
    .map((t) => ({ ...t, id: makeId(), createdAt: today }))

  const added = <T extends object>(current: T[], incoming: T[], key: (x: T) => string) => {
    const seen = new Set(current.map(key))
    return [...current, ...incoming.filter((x) => !seen.has(key(x))).map((x) => ({ ...x, id: makeId() }))]
  }
  const body = new Map(data.body.map((b) => [b.date, b]))
  for (const b of result.body) body.set(b.date, { ...body.get(b.date), ...b })

  return {
    ...data,
    workouts: added<Omit<Workout, 'id'>>(data.workouts, result.workouts, (w) => `${w.date}|${w.modality}|${w.minutes}|${w.distanceKm}`) as Workout[],
    meals: added<Omit<MealEntry, 'id'>>(data.meals, result.meals, (m) => `${m.date}|${m.meal}|${m.name}|${m.kcal}`) as MealEntry[],
    body: [...body.values()].sort((a, b) => a.date.localeCompare(b.date)),
    metrics: [...metrics.values()].sort((a, b) => a.date.localeCompare(b.date)),
    transactions: [...data.transactions, ...newTx],
    tasks: [...data.tasks, ...newTasks],
  }
}
