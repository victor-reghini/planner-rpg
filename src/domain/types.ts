export type AreaId = 'estudos' | 'profissional' | 'financas' | 'fisico' | 'lazer'
export type Difficulty = 'facil' | 'media' | 'dificil'
export type Period = 'manha' | 'tarde' | 'noite' | 'qualquer'

export type Recurrence =
  | { kind: 'diaria' }
  | { kind: 'dias'; weekdays: number[] } // 0 = domingo
  | { kind: 'semanal'; times: number }
  | { kind: 'unica'; due?: string }

export interface Task {
  id: string
  title: string
  area: AreaId
  goalId?: string
  minutes: number
  difficulty: Difficulty
  priority: 1 | 2 | 3
  recurrence: Recurrence
  period: Period
  /** 'HH:MM' quando a tarefa tem horário marcado */
  fixedTime?: string
  createdAt: string
}

export interface Goal {
  id: string
  title: string
  area: AreaId
  target: number
  unit: string
  deadline: string
  createdAt: string
  /** true: o progresso conta as missões concluídas das tarefas vinculadas */
  countsTasks: boolean
  /** usado quando countsTasks é false (ex.: R$ guardados) */
  current: number
}

export interface CalEvent {
  id: string
  title: string
  date: string
  start: string
  end: string
  allDay?: boolean
  /** repetição semanal a partir de `date` */
  weekdays?: number[]
  source: 'manual' | 'ics' | 'exemplo'
}

export interface Completion {
  id: string
  taskId: string
  title: string
  area: AreaId
  date: string
  minutes: number
  xp: number
  coins: number
}

export interface Metric {
  date: string
  sleepHours?: number
  steps?: number
  workoutMinutes?: number
  screenMinutes?: number
}

export interface Transaction {
  id: string
  date: string
  /** negativo = despesa */
  amount: number
  category: string
  description: string
}

export interface Reward {
  id: string
  title: string
  cost: number
}

export interface Purchase {
  id: string
  title: string
  cost: number
  date: string
}

export interface Settings {
  name: string
  wake: string
  sleep: string
  monthlyBudget: number
  screenLimitMinutes: number
}

export interface AppData {
  version: 1
  isDemo: boolean
  settings: Settings
  tasks: Task[]
  goals: Goal[]
  events: CalEvent[]
  completions: Completion[]
  metrics: Metric[]
  transactions: Transaction[]
  rewards: Reward[]
  purchases: Purchase[]
}
