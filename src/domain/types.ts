export type AreaId = 'estudos' | 'profissional' | 'financas' | 'fisico' | 'lazer' | 'saude'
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
  /** hábito medido por um módulo: conclui sozinho quando a meta é batida */
  link?: HabitLink
}

export type HabitKind = 'agua' | 'treino' | 'leitura' | 'refeicoes' | 'proteina' | 'sono' | 'gastos' | 'medidas' | 'foco'

export interface HabitLink {
  kind: HabitKind
  target: number
  modality?: Modality
}

export type GoalMetric = 'tarefas' | 'manual' | 'peso' | 'gordura' | 'cintura' | 'treinos' | 'km' | 'livros'

export interface Goal {
  id: string
  title: string
  area: AreaId
  target: number
  unit: string
  deadline: string
  createdAt: string
  /** como medir; ausente em dados antigos, que usam countsTasks */
  metric?: GoalMetric
  /** valor inicial, para metas de corpo (peso, gordura, cintura) */
  start?: number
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
  source: 'manual' | 'ics' | 'exemplo' | 'google'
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
  /** criada por um módulo; some se o registro for apagado */
  auto?: boolean
}

export interface Metric {
  date: string
  sleepHours?: number
  steps?: number
  workoutMinutes?: number
  screenMinutes?: number
  waterMl?: number
}

export interface Transaction {
  id: string
  date: string
  /** negativo = despesa */
  amount: number
  category: string
  description: string
  accountId?: string
  /** marca a linha do extrato que gerou ou confirmou o lançamento */
  importId?: string
}

export interface Account {
  id: string
  name: string
  /** saldo informado pelo banco ou pela pessoa num dia; `counted` são os lançamentos desse dia já incluídos */
  anchor?: { balance: number; date: string; counted: string[] }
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
  monthlyIncome: number
  monthlySavings: number
  emergencyReserve: number
  heightCm: number
  birthYear: number
  sex: 'f' | 'm'
  activity: 1.2 | 1.375 | 1.55 | 1.725
  objective: 'perder' | 'manter' | 'ganhar'
  waterTargetMl: number
}

export type Modality =
  | 'musculacao' | 'corrida' | 'caminhada' | 'ciclismo' | 'natacao'
  | 'funcional' | 'yoga' | 'mobilidade' | 'luta' | 'esporte' | 'danca'

export interface SetEntry {
  reps: number
  load: number
  done?: boolean
}

export interface Exercise {
  name: string
  sets: SetEntry[]
}

export interface Workout {
  id: string
  date: string
  modality: Modality
  title: string
  minutes: number
  distanceKm?: number
  exercises?: Exercise[]
  notes?: string
}

export interface Routine {
  id: string
  name: string
  modality: Modality
  notes?: string
  exercises: { name: string; sets: number; reps: number; load: number }[]
}

export interface Session extends Workout {
  startedAt: number
}

export interface Food {
  id: string
  name: string
  /** valores por 100 g */
  kcal: number
  protein: number
  carbs: number
  fat: number
}

export type MealKind = 'cafe' | 'almoco' | 'lanche' | 'jantar'

export interface MealEntry {
  id: string
  date: string
  meal: MealKind
  name: string
  grams: number
  kcal: number
  protein: number
  carbs: number
  fat: number
}

export interface Body {
  date: string
  weight?: number
  bodyFat?: number
  neck?: number
  chest?: number
  waist?: number
  hip?: number
  arm?: number
  thigh?: number
}

export type BookStatus = 'quero' | 'lendo' | 'lido' | 'abandonado'

export interface Book {
  id: string
  title: string
  author: string
  pages: number
  page: number
  status: BookStatus
  rating?: number
  review?: string
  startedAt?: string
  finishedAt?: string
}

export interface ReadingSession {
  id: string
  bookId: string
  date: string
  pages: number
  minutes: number
}

export interface Subscription {
  id: string
  name: string
  amount: number
  cycle: 'mensal' | 'anual'
  day: number
  /** 1-12, só para anuais */
  month?: number
  category: string
  active: boolean
}

export interface Bill {
  id: string
  name: string
  amount: number
  day: number
  category: string
  /** 'AAAA-MM' quando é uma conta de um mês só */
  only?: string
}

export interface Card {
  id: string
  name: string
  limit: number
  closingDay: number
  dueDay: number
}

export interface CardPurchase {
  id: string
  cardId: string
  date: string
  amount: number
  installments: number
  description: string
  category: string
  /** mês ('AAAA-MM') da primeira parcela, quando veio da fatura; sem ele, calcula pela data */
  invoice?: string
  /** parcelas anteriores à primeira conhecida: a compra já estava em andamento */
  offset?: number
  importId?: string
}

/** liga um pagamento ao lançamento que ele criou */
export interface Payment {
  key: string
  txId: string
}

export interface Wish {
  id: string
  title: string
  price: number
  installments: number
  necessity: number
  category: string
  createdAt: string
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
  workouts: Workout[]
  routines: Routine[]
  session: Session | null
  foods: Food[]
  meals: MealEntry[]
  body: Body[]
  books: Book[]
  readings: ReadingSession[]
  subscriptions: Subscription[]
  bills: Bill[]
  cards: Card[]
  cardPurchases: CardPurchase[]
  payments: Payment[]
  wishes: Wish[]
  categoryBudgets: Record<string, number>
  checkins: CheckIn[]
  focus: FocusSession[]
  timer: { startedAt: number; minutes: number } | null
  debts: Debt[]
  challenges: Challenge[]
  shopping: ShoppingItem[]
  /** agendas do Google que não entram no planejamento */
  skippedCalendars: string[]
  accounts: Account[]
}

export interface CheckIn {
  date: string
  energy?: number
  mood?: number
  note?: string
}

export interface FocusSession {
  id: string
  date: string
  minutes: number
}

export interface Debt {
  id: string
  name: string
  /** saldo devedor no cadastro */
  balance: number
  monthly: number
  /** juros ao mês, em % */
  rate: number
  day: number
}

export interface Challenge {
  id: string
  title: string
  days: number
  start: string
  taskIds: string[]
}

export interface ShoppingItem {
  id: string
  name: string
  done: boolean
}
