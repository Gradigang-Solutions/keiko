import type { QueryMap } from '@keiko/commands'
import { plainLine } from '@keiko/core'

export type CardSummary = QueryMap['card.search']['result']['cards'][number]

const questions = new Map<string, { front: string; text: string }>()
export function questionOf(card: Pick<CardSummary, 'id' | 'front'>): string {
  const known = questions.get(card.id)
  if (known?.front === card.front) return known.text
  const text = plainLine(card.front)
  questions.set(card.id, { front: card.front, text })
  return text
}
