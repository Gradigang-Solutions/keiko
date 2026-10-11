import type { Projection } from './define.ts'
import { cardsProjection, decksProjection, topicsProjection } from './content.ts'
import { highlightsProjection, materialsProjection, proposalsProjection } from './material.ts'
import { reviewsProjection, sessionsProjection } from './review.ts'
import { schedulesProjection } from './schedules.ts'
import { settingsProjection, shortcutsProjection } from './settings.ts'

/** Every projection, in the order they apply to an event. */
export const projections: readonly Projection[] = [
  settingsProjection,
  shortcutsProjection,
  decksProjection,
  topicsProjection,
  cardsProjection,
  reviewsProjection,
  sessionsProjection,
  materialsProjection,
  highlightsProjection,
  proposalsProjection,
  // Last: it reads what the others wrote for the same event.
  schedulesProjection,
]
