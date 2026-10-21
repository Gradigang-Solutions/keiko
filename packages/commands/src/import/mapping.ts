import type {
  AnkiCard,
  AnkiDeck,
  AnkiNoteType,
  AnkiPreset,
  AnkiReview,
  AnkiSettings,
} from '@keiko/anki'
import {
  DAY_MS,
  derivedId,
  flagColors,
  normalizeTopicPath,
  ratings,
  studyDay,
  studyDayStart,
  type FlagColor,
  type NoteTypeSnapshot,
  type PresetSettings,
  type ReviewRating,
} from '@keiko/core'

/**
 * Anki's model to Keiko's (import.md §4): pure, the same on every device for the same file, so
 * every id is derived from Anki's.
 */
export const ids = {
  noteType: (ankiId: number) => derivedId(`anki:noteType:${ankiId}`),
  deck: (ankiId: number) => derivedId(`anki:deck:${ankiId}`),
  preset: (ankiId: number) => derivedId(`anki:preset:${ankiId}`),
  note: (guid: string) => derivedId(`anki:note:${guid}`),
  /** Reviews and changes by their card and log entry: the same entry imported twice is one. */
  review: (cardId: number, logId: number) => derivedId(`anki:review:${cardId}:${logId}`),
  change: (cardId: number, logId: number) => derivedId(`anki:change:${cardId}:${logId}`),
  /** One session per study day for imported reviews. */
  session: (day: string) => derivedId(`anki:session:${day}`),
}

/** Field ids `f<ord>`, template ids `t<ord>`; imported fields are HTML. */
export function noteTypeOf(type: AnkiNoteType, name: string, createdAt: number): NoteTypeSnapshot {
  return {
    name,
    kind: type.kind,
    fields: type.fields.map((field) => ({
      id: `f${field.ord}`,
      name: field.name,
      format: 'html' as const,
    })),
    templates: type.templates.map((template) => ({
      id: `t${template.ord}`,
      name: template.name,
      front: template.front,
      back: template.back,
    })),
    css: type.css,
    createdAt,
  }
}

/** Which card of its note an Anki card is: a template, or a cloze number (ord 0 is `c1`). */
export function slotOf(type: Pick<AnkiNoteType, 'kind'>, ord: number): string {
  return type.kind === 'cloze' ? `c${ord + 1}` : `t${ord}`
}

export function fieldsOf(type: AnkiNoteType, values: readonly string[]): Record<string, string> {
  return Object.fromEntries(type.fields.map((field) => [`f${field.ord}`, values[field.ord] ?? '']))
}

export const flagOf = (flag: number): FlagColor | null => flagColors[flag - 1] ?? null

/**
 * A tag as a topic path: Anki allows characters topics don't, which become `-` (the tag as Anki
 * had it is the topic's title). Null when nothing usable is left.
 */
export function topicOf(tag: string): { path: string; title: string | null } | null {
  const direct = normalizeTopicPath(tag)
  if (direct) return { path: direct, title: null }
  const segments = tag
    .split('::')
    .map((segment) =>
      segment
        .trim()
        .replace(/[^\p{L}\p{M}\p{N}_.-]+/gu, '-')
        .replace(/^[^\p{L}\p{N}]+/u, '')
        .replace(/-+$/u, ''),
    )
    .filter((segment) => segment !== '')
  const path = segments.length ? normalizeTopicPath(segments.join('::')) : null
  return path ? { path, title: tag.split('::').at(-1)!.trim() } : null
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

/** Anki's steps in minutes as Keiko's (`1m`, `6h`, `2d`); null when there are none. */
export function stepsOf(minutes: readonly number[]): string[] | null {
  const steps = minutes
    .filter((m) => m > 0)
    .map((m) => {
      const whole = Math.max(1, Math.round(m))
      if (whole % 1440 === 0) return `${whole / 1440}d`
      if (whole % 60 === 0) return `${whole / 60}h`
      return `${whole}m`
    })
  return steps.length ? steps : null
}

/** A preset's settings, kept within what Keiko's settings accept. */
export function presetSettingsOf(
  preset: AnkiPreset,
  settings: AnkiSettings,
): Partial<PresetSettings> {
  const params = preset.fsrsParams
  return {
    newPerDay: clamp(preset.newPerDay, 0, 9999),
    maxReviewsPerDay: clamp(preset.reviewsPerDay, 0, 99999),
    scheduler: settings.fsrs ? 'fsrs' : 'sm2',
    desiredRetention: clamp(preset.desiredRetention, 0.7, 0.99),
    learningSteps: stepsOf(preset.learnSteps),
    relearningSteps: stepsOf(preset.relearnSteps),
    maxInterval: clamp(Math.round(preset.maxInterval), 1, 36500),
    fsrsWeights: [17, 19, 21].includes(params.length) ? [...params] : null,
    startingEase: clamp(preset.initialEase, 1.3, 5),
    easyBonus: clamp(preset.easyMultiplier, 1, 5),
    hardMultiplier: clamp(preset.hardMultiplier, 0.5, 3),
    intervalModifier: clamp(preset.intervalMultiplier, 0.1, 5),
    lapseMultiplier: clamp(preset.lapseMultiplier, 0, 1),
    minimumLapseInterval: clamp(Math.round(preset.minimumLapseInterval), 1, 365),
    graduatingInterval: clamp(Math.round(preset.graduatingGood), 1, 365),
    easyInterval: clamp(Math.round(preset.graduatingEasy), 1, 365),
  }
}

/** The deck a card belongs to: a filtered deck's card goes back to the deck it came from. */
export const homeDeckOf = (card: AnkiCard) => card.originalDeckId || card.deckId

/** Decks to create: those chosen and their ancestors, top first; never filtered decks. */
export function decksToCreate(decks: readonly AnkiDeck[], chosen: ReadonlySet<number>): AnkiDeck[] {
  const byPath = new Map(decks.map((deck) => [deck.path.join('\u001f'), deck]))
  const wanted = new Map<number, AnkiDeck>()
  for (const deck of decks) {
    if (!chosen.has(deck.id) || deck.filtered) continue
    for (let n = 1; n <= deck.path.length; n++) {
      const ancestor = byPath.get(deck.path.slice(0, n).join('\u001f'))
      if (ancestor && !ancestor.filtered) wanted.set(ancestor.id, ancestor)
    }
  }
  return [...wanted.values()].toSorted((a, b) => a.path.length - b.path.length || a.id - b.id)
}

/**
 * When Anki has a review card due (ms): a due date set by hand keeps it; null for cards not in review.
 * Review cards' due is a day number counted from the collection's creation day, which starts at
 * Anki's day start (`createdAt`). It becomes the start of the study day (`dayStart` in `zone`)
 * holding the middle of Anki's day: a clock change, or a day start other than Anki's by less
 * than half a day, doesn't move it to the day before or after.
 */
export function ankiDueOf(
  card: AnkiCard,
  settings: AnkiSettings,
  time: { zone: string; dayStart: string },
): number | null {
  if (card.type !== 2) return null
  const day = card.originalDeckId ? card.originalDue : card.due
  const middle = settings.createdAt * 1000 + day * DAY_MS + DAY_MS / 2
  return studyDayStart(studyDay(middle, time.zone, time.dayStart), time.zone, time.dayStart)
}

/** An answer's rating; null for log entries that aren't answers. */
export const ratingOf = (review: AnkiReview): ReviewRating | null =>
  review.button >= 1 && review.button <= 4 ? ratings[review.button - 1]! : null
