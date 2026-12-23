import type { AreaId } from './types'

export interface Area {
  id: AreaId
  name: string
  attribute: string
}

/** A ordem define o slot de cor (--area-1..6), validado para daltonismo. */
export const AREAS: Area[] = [
  { id: 'estudos', name: 'Estudos', attribute: 'Sabedoria' },
  { id: 'profissional', name: 'Profissional', attribute: 'Ofício' },
  { id: 'financas', name: 'Finanças', attribute: 'Fortuna' },
  { id: 'fisico', name: 'Físico', attribute: 'Vigor' },
  { id: 'lazer', name: 'Lazer', attribute: 'Ânimo' },
  { id: 'saude', name: 'Saúde', attribute: 'Vitalidade' },
]

export const areaById = (id: AreaId): Area => AREAS.find((a) => a.id === id)!
export const areaColor = (id: AreaId): string => `var(--area-${AREAS.findIndex((a) => a.id === id) + 1})`
