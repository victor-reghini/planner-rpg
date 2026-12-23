// Valores aproximados por 100 g, para estimativa. Marcas e preparos variam: confira o rótulo.
import type { Body, Food, MealEntry, MealKind, Settings } from './types'

const f = (name: string, kcal: number, protein: number, carbs: number, fat: number): Food => ({ id: name, name, kcal, protein, carbs, fat })

export const FOODS: Food[] = [
  f('Arroz branco cozido', 128, 2.5, 28, 0.2), f('Arroz integral cozido', 124, 2.6, 26, 1), f('Feijão carioca cozido', 76, 4.8, 14, 0.5),
  f('Feijão preto cozido', 77, 4.5, 14, 0.5), f('Lentilha cozida', 93, 6.3, 16, 0.5), f('Grão-de-bico cozido', 164, 8.9, 27, 2.6),
  f('Macarrão cozido', 157, 5.8, 31, 0.9), f('Batata inglesa cozida', 52, 1.2, 12, 0), f('Batata-doce cozida', 77, 0.6, 18, 0.1),
  f('Mandioca cozida', 125, 0.6, 30, 0.3), f('Pão francês', 300, 8, 59, 3), f('Pão integral', 253, 9.4, 50, 3.7),
  f('Tapioca (goma hidratada)', 240, 0, 60, 0), f('Cuscuz de milho', 113, 2.2, 25, 0.7), f('Aveia em flocos', 394, 14, 67, 8.5),
  f('Peito de frango grelhado', 159, 32, 0, 2.5), f('Sobrecoxa de frango assada', 215, 27, 0, 12), f('Patinho grelhado', 219, 36, 0, 7),
  f('Carne moída refogada', 212, 27, 0, 11), f('Alcatra grelhada', 235, 32, 0, 11), f('Lombo de porco assado', 210, 36, 0, 6),
  f('Tilápia grelhada', 128, 26, 0, 2.7), f('Salmão grelhado', 229, 24, 0, 14), f('Atum em conserva', 166, 26, 0, 6),
  f('Ovo cozido', 146, 13, 0.6, 9.5), f('Leite integral', 61, 3.2, 4.7, 3.3), f('Leite desnatado', 35, 3.4, 5, 0.2),
  f('Iogurte natural', 51, 4.1, 1.9, 3), f('Queijo minas frescal', 264, 17, 3.2, 20), f('Queijo muçarela', 330, 23, 3, 25),
  f('Whey protein (pó)', 390, 78, 8, 6), f('Banana', 92, 1.4, 24, 0.1), f('Maçã', 56, 0.3, 15, 0),
  f('Mamão', 40, 0.5, 10, 0.1), f('Laranja', 46, 1, 12, 0.1), f('Abacate', 96, 1.2, 6, 8.4),
  f('Morango', 30, 0.9, 6.8, 0.3), f('Alface', 11, 1.3, 1.7, 0.2), f('Tomate', 15, 1.1, 3.1, 0.2),
  f('Brócolis cozido', 25, 2.1, 4.4, 0.5), f('Cenoura crua', 34, 1.3, 7.7, 0.2), f('Azeite de oliva', 884, 0, 0, 100),
  f('Manteiga', 726, 0.4, 0.1, 82), f('Pasta de amendoim', 589, 25, 20, 50), f('Castanha-do-pará', 643, 14, 15, 63),
  f('Açúcar', 387, 0, 100, 0), f('Chocolate ao leite', 540, 7, 60, 30), f('Pizza de muçarela', 266, 11, 33, 10),
  f('Café sem açúcar', 2, 0.1, 0.3, 0), f('Refrigerante de cola', 37, 0, 9.5, 0),
]

export const MEALS: Record<MealKind, string> = { cafe: 'Café da manhã', almoco: 'Almoço', lanche: 'Lanches', jantar: 'Jantar' }

export function portion(food: Food, grams: number) {
  const k = grams / 100
  return {
    name: food.name,
    grams,
    kcal: Math.round(food.kcal * k),
    protein: +(food.protein * k).toFixed(1),
    carbs: +(food.carbs * k).toFixed(1),
    fat: +(food.fat * k).toFixed(1),
  }
}

export const totals = (meals: MealEntry[]) =>
  meals.reduce(
    (t, m) => ({ kcal: t.kcal + m.kcal, protein: t.protein + m.protein, carbs: t.carbs + m.carbs, fat: t.fat + m.fat }),
    { kcal: 0, protein: 0, carbs: 0, fat: 0 },
  )

export const latest = (body: Body[], key: Exclude<keyof Body, 'date'>, before?: string): number | undefined =>
  body
    .filter((b) => b[key] !== undefined && (!before || b.date < before))
    .sort((a, b) => b.date.localeCompare(a.date))[0]?.[key]

/** Mifflin-St Jeor. Estimativa geral, não substitui nutricionista. */
export function targets(settings: Settings, body: Body[], today: string) {
  const weight = latest(body, 'weight')
  if (!weight || !settings.heightCm || !settings.birthYear)
    return { kcal: 2000, protein: 100, carbs: 250, fat: 65, estimated: false }
  const age = Number(today.slice(0, 4)) - settings.birthYear
  const bmr = 10 * weight + 6.25 * settings.heightCm - 5 * age + (settings.sex === 'm' ? 5 : -161)
  const adjust = { perder: -450, manter: 0, ganhar: 300 }[settings.objective]
  const kcal = Math.round((bmr * settings.activity + adjust) / 10) * 10
  const protein = Math.round(weight * 1.8)
  const fat = Math.round(weight * 0.9)
  const carbs = Math.max(0, Math.round((kcal - protein * 4 - fat * 9) / 4))
  return { kcal, protein, carbs, fat, estimated: true }
}

/** percentual de gordura pelo método da Marinha dos EUA (medidas em cm) */
export function navyBodyFat(sex: 'f' | 'm', height: number, neck?: number, waist?: number, hip?: number) {
  if (!height || !neck || !waist || (sex === 'f' && !hip)) return undefined
  const girth = sex === 'm' ? waist - neck : waist + hip! - neck
  if (girth <= 0) return undefined
  const density =
    sex === 'm'
      ? 1.0324 - 0.19077 * Math.log10(girth) + 0.15456 * Math.log10(height)
      : 1.29579 - 0.35004 * Math.log10(girth) + 0.221 * Math.log10(height)
  const bf = 495 / density - 450
  return bf > 2 && bf < 70 ? +bf.toFixed(1) : undefined
}
