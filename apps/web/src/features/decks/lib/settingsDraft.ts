import { type EffectiveDeckSettings, sameJson, type StudySettingsSource } from '@keiko/core'

export type StudyKey = keyof EffectiveDeckSettings
/** A deck's or preset's own settings: null or missing inherits. */
export type Own = { [K in StudyKey]?: EffectiveDeckSettings[K] | null }
export type SetStudySetting = (key: StudyKey, value: unknown) => void
export interface Inherited {
  from: StudySettingsSource
  values: EffectiveDeckSettings
}

const LIMIT_KEYS: readonly StudyKey[] = ['newPerDay', 'maxReviewsPerDay']

export function editedSettings(draft: Own, saved: Own) {
  return Object.fromEntries(
    Object.entries(draft).filter(
      ([key, value]) => !sameJson(value ?? null, saved[key as StudyKey] ?? null),
    ),
  )
}

export function withEdit(
  draft: Own,
  saved: Own,
  inherited: Inherited,
  key: StudyKey,
  value: unknown,
): Own {
  const unchanged = saved[key] == null && sameJson(value ?? null, inherited.values[key])
  return { ...draft, [key]: unchanged ? null : value }
}

export function shownSettings(own: Own, { values }: Inherited): EffectiveDeckSettings {
  const set = Object.fromEntries(Object.entries(own).filter(([, value]) => value != null))
  const shown = { ...values, ...set } as EffectiveDeckSettings
  const followsSteps =
    own.relearningSteps == null && sameJson(values.relearningSteps, values.learningSteps.slice(-1))
  return followsSteps ? { ...shown, relearningSteps: shown.learningSteps.slice(-1) } : shown
}

export const editsReach = (
  edits: Record<string, unknown>,
  deck: { subdecks: number; inheritingSubdecks: number },
): number => (LIMIT_KEYS.some((key) => key in edits) ? deck.subdecks : deck.inheritingSubdecks)

export type ParentLimits = {
  [K in 'newPerDay' | 'maxReviewsPerDay']: { name: string; limit: number } | null
}

export const heldTo = (
  parents: ParentLimits | undefined,
  key: 'newPerDay' | 'maxReviewsPerDay',
  shown: EffectiveDeckSettings,
) => {
  const parent = parents?.[key]
  return parent && parent.limit < shown[key] ? parent : null
}
