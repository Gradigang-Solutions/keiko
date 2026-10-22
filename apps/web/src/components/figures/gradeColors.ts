import type { ReviewRating } from '@keiko/core'

/** Each grade's colour: as text, as a fill, and as a CSS value for inline styles. */
export const gradeColors: Record<ReviewRating, { text: string; fill: string; value: string }> = {
  again: { text: 'text-red', fill: 'bg-red', value: 'var(--red)' },
  hard: { text: 'text-brown', fill: 'bg-brown', value: 'var(--brown)' },
  good: { text: 'text-brand-text', fill: 'bg-brand', value: 'var(--accent)' },
  easy: { text: 'text-green', fill: 'bg-green', value: 'var(--green)' },
}
