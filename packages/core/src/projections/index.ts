import type { Projection } from './define.ts'
import {
  decksProjection,
  notesProjection,
  noteTypesProjection,
  presetsProjection,
  topicsProjection,
} from './content.ts'
import { highlightsProjection, materialsProjection, proposalsProjection } from './material.ts'
import { reviewsProjection, sessionsProjection } from './review.ts'
import { schedulesProjection } from './schedules.ts'
import { reviewBucketsProjection } from './buckets.ts'
import { importsProjection } from './imports.ts'
import { tableNames } from './tables.ts'
import { accountProjection } from './account.ts'
import { settingsProjection, shortcutsProjection } from './settings.ts'

/** Every projection, in the order they apply to an event. */
export const projections: readonly Projection[] = [
  settingsProjection,
  shortcutsProjection,
  decksProjection,
  presetsProjection,
  topicsProjection,
  noteTypesProjection,
  notesProjection,
  reviewsProjection,
  sessionsProjection,
  materialsProjection,
  highlightsProjection,
  proposalsProjection,
  reviewBucketsProjection,
  importsProjection,
  accountProjection,
  // Last: it reads what the others wrote for the same event.
  schedulesProjection,
]

// Every table has exactly one owning projection: a rebuild clears and rebuilds exactly its own.
for (const table of tableNames) {
  const owners = projections.filter((projection) => projection.tables.includes(table))
  if (owners.length !== 1) {
    throw new Error(`Table ${table} has ${owners.length} owning projections, not one`)
  }
}
