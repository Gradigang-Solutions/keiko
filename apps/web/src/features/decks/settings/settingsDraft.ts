import { type EffectiveDeckSettings, sameJson } from '@keiko/core'

export type StudyKey = keyof EffectiveDeckSettings
/** A deck's or preset's own settings: null or missing inherits. */
export type Own = { [K in StudyKey]?: EffectiveDeckSettings[K] | null }
export type SetStudySetting = (key: StudyKey, value: unknown) => void

/** The draft's values that differ from the saved ones. */
export function editedSettings(draft: Own, saved: Own) {
  return Object.fromEntries(
    Object.entries(draft).filter(
      ([key, value]) => !sameJson(value ?? null, saved[key as StudyKey] ?? null),
    ),
  )
}
