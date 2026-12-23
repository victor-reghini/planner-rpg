// Datas são sempre 'AAAA-MM-DD' no fuso local; nunca toISOString().
const pad = (n: number) => String(n).padStart(2, '0')

export const toKey = (d: Date): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

export const fromKey = (key: string): Date => {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y!, m! - 1, d!, 12)
}

export const addDays = (key: string, n: number): string => {
  const d = fromKey(key)
  d.setDate(d.getDate() + n)
  return toKey(d)
}

export const diffDays = (a: string, b: string): number =>
  Math.round((fromKey(b).getTime() - fromKey(a).getTime()) / 86_400_000)

export const weekday = (key: string): number => fromKey(key).getDay()

/** segunda-feira da semana */
export const weekStart = (key: string): string => addDays(key, -((weekday(key) + 6) % 7))

export const toMinutes = (hhmm: string): number => {
  const [h, m] = hhmm.split(':').map(Number)
  return h! * 60 + m!
}

export const toHHMM = (min: number): string => `${pad(Math.floor(min / 60) % 24)}:${pad(min % 60)}`

export const formatDay = (key: string, opts: Intl.DateTimeFormatOptions = { weekday: 'long', day: 'numeric', month: 'long' }) =>
  fromKey(key).toLocaleDateString('pt-BR', opts)

export const formatDuration = (min: number): string => {
  if (min < 60) return `${min} min`
  const h = Math.floor(min / 60)
  const m = min % 60
  return m ? `${h}h${pad(m)}` : `${h}h`
}
