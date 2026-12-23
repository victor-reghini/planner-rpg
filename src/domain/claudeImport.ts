// Ponte com o Claude enquanto não existe conector: o app gera o pedido, o Claude
// devolve um JSON e o app valida e mescla. O mesmo formato servirá ao futuro servidor MCP.
import { AREAS } from './areas'
import type { AppData, AreaId, Difficulty, Metric, Task, Transaction } from './types'

export interface ImportResult {
  metrics: Metric[]
  transactions: Omit<Transaction, 'id'>[]
  tasks: Omit<Task, 'id' | 'createdAt'>[]
  warnings: string[]
}

export function buildPrompt(today: string): string {
  return `Você está me ajudando a alimentar meu Planner RPG. Hoje é ${today}.
Vou anexar prints, extratos ou fotos (saúde, tempo de tela, gastos) ou descrever o que fiz.
Extraia somente o que estiver nos anexos ou no meu texto. Não estime nem invente valores.
Responda apenas com um bloco JSON neste formato, omitindo o que não tiver:

{
  "tipo": "planner-rpg",
  "metricas": [{ "data": "AAAA-MM-DD", "sono_horas": 7.5, "passos": 8000, "treino_min": 40, "tela_min": 210 }],
  "transacoes": [{ "data": "AAAA-MM-DD", "valor": -42.9, "categoria": "alimentação", "descricao": "almoço" }],
  "tarefas": [{ "titulo": "Revisar capítulo 3", "area": "estudos", "minutos": 30, "dificuldade": "media", "prazo": "AAAA-MM-DD" }]
}

Regras: despesas têm valor negativo; "area" é uma de ${AREAS.map((a) => a.id).join(', ')}; "dificuldade" é facil, media ou dificil.`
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

  return { metrics, transactions, tasks, warnings }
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

  return {
    ...data,
    metrics: [...metrics.values()].sort((a, b) => a.date.localeCompare(b.date)),
    transactions: [...data.transactions, ...newTx],
    tasks: [...data.tasks, ...newTasks],
  }
}
