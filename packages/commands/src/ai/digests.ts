import { CommandError } from '../errors.ts'
import {
  addDays,
  answerIs,
  DAY_MS,
  isStatusTag,
  isWithinTopic,
  reviewKind,
  topicLineage,
  WEAK_SPOT_DAYS,
  weakSpotsOf,
  type CardRow,
  type ReviewRating,
  type StudyView,
} from '@keiko/core'
import { fieldText } from '@keiko/markdown'
import {
  deckPath,
  deckSubtree,
  liveCards,
  liveTopics,
  noteTypeOf,
  requireTopic,
} from '../content/lookup.ts'
import type { CommandContext, QueryContext } from '../define.ts'
import type { StatsRange } from '../ui/types.ts'
import {
  AGAIN_BLOCK,
  againBlocks,
  reviewForecastGet,
  reviewSessionGet,
  studyView,
} from '../review/queries.ts'
import {
  periodFigures,
  statsByDeckGet,
  statsByTopicGet,
  statsRetentionGet,
  statsSummaryGet,
} from '../stats/queries.ts'
import { clip } from './views.ts'
import { whole } from '../paging.ts'

/** Computed for the model, so it reasons over the numbers rather than counting reviews itself. */

export function readsOf(ctx: CommandContext): QueryContext {
  return {
    services: ctx.services,
    store: ctx.store,
    settings: ctx.settings,
    actor: ctx.actor,
    commands: [],
    now: ctx.clock.now(),
    timeZone: ctx.clock.timeZone,
    history: ctx.history,
    dryRun: () =>
      Promise.reject(new CommandError('failed', "A proposal can't be dry-run inside a run")),
  }
}

const DIGEST_FIELD_CHARS = 160

const percent = (share: number | null) =>
  share === null ? 'none' : `${Math.round(share * 1000) / 10}%`
const seconds = (ms: number) => `${Math.round(ms / 100) / 10} s`

const timeOf = (at: number, timeZone: string) =>
  new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit' }).format(at)

function noteTexts(q: QueryContext) {
  const texts = new Map<string, Promise<string>>()
  return (card: CardRow) => {
    if (!texts.has(card.noteId))
      texts.set(
        card.noteId,
        (async () => {
          const note = await q.store.get('notes', card.noteId)
          const type = note ? await noteTypeOf(q.store, note.noteTypeId) : undefined
          if (!note || note.deleted || !type) return '(note missing)'
          return type.fields
            .map((field) => [
              field.name,
              clip(
                fieldText(note.fields[field.id] ?? '', field.format).replace(/\s+/g, ' '),
                DIGEST_FIELD_CHARS,
              ),
            ])
            .filter(([, value]) => value !== '')
            .slice(0, 2)
            .map(([name, value]) => `${name}: “${value}”`)
            .join(' / ')
        })(),
      )
    return texts.get(card.noteId)!
  }
}

/** Anki's status tags (`leech`, `marked`) say how a card went, not what it's about. */
const topicsOf = (card: CardRow) => card.tags.filter((tag) => !isStatusTag(tag))

function cardWhere(view: StudyView, card: CardRow) {
  const status = card.tags.filter(isStatusTag)
  return `card ${card.id} (note ${card.noteId}; deck ${deckPath(view.decks, card.deckId)}; topics ${topicsOf(card).join(', ') || 'none'}${status.length > 0 ? `; Anki tags ${status.join(', ')}` : ''})`
}

function stateOf(view: StudyView, cardId: string): string {
  const state = view.states.get(cardId)
  if (!state || state.state === 'new') return 'new'
  const memory =
    state.stability !== null && state.difficulty !== null
      ? `, stability ${Math.round(state.stability * 10) / 10} d, difficulty ${Math.round(state.difficulty * 10) / 10}`
      : ''
  return `${state.state}, interval ${state.interval} d${memory}, ${state.reps} reviews, ${state.lapses} lapses`
}

const gradeLine = (grades: Record<ReviewRating, number>) =>
  `again ${grades.again}, hard ${grades.hard}, good ${grades.good}, easy ${grades.easy}`

const MISSED_CARDS = 40
const SLOW_CARDS = 15

export async function sessionDigest(q: QueryContext, sessionId: string): Promise<string> {
  const session = await reviewSessionGet.run({ sessionId }, q)
  const ids = [...new Set(session.events.map((event) => event.cardId))]
  const view = await studyView(q, { cardIds: ids })
  const cards = new Map(view.cards.map((card) => [card.id, card]))
  const textOf = noteTexts(q)
  const goal = await q.settings.get('review.retention')
  const usual = (await periodFigures(q, '1m', undefined)).current
  const answers = session.events.length
  const lines = [
    `Digest of review session ${session.id}, computed by Keiko (use these numbers rather than counting):`,
    `- ${session.date}, ${timeOf(session.startedAt, q.timeZone)}–${timeOf(session.endedAt, q.timeZone)}: ${answers} answers on ${ids.length} cards in ${Math.max(1, Math.round(session.durationMs / 60_000))} min, ${seconds(session.durationMs / Math.max(1, answers))} an answer${usual.seconds === null ? '' : ` (usual over the last 30 days: ${usual.seconds} s)`}.`,
    `- Retention on review cards: ${percent(session.retention)}, goal ${percent(goal)} (last 30 days: ${percent(usual.retention)}). New cards learned: ${session.learned}, ${session.stillLearning} still learning.`,
  ]
  const byKind = new Map<string, Record<ReviewRating, number>>()
  for (const event of session.events) {
    const grades = byKind.get(event.kind) ?? { again: 0, hard: 0, good: 0, easy: 0 }
    grades[event.rating]++
    byKind.set(event.kind, grades)
  }
  lines.push(
    `- Grades by the card's state before the answer: ${[...byKind].map(([kind, grades]) => `${kind}: ${gradeLine(grades)}`).join('; ')}.`,
    // Counts, the last block holding what's left ("1 of 18"): not the chart's rates.
    `- Again per ${AGAIN_BLOCK} cards, in order: ${againBlocks(session.events)
      .map((block) => `${block.again} of ${block.answers}`)
      .join(', ')}.`,
  )
  if (session.slipped.length > 0)
    lines.push(
      `- Topics that slipped (lapses): ${session.slipped.map((topic) => `${topic.path} ${topic.lapses}`).join(', ')}.`,
    )

  const tally = new Map<string, { again: number; ms: number; slowestGood: number }>()
  for (const event of session.events) {
    const row = tally.get(event.cardId) ?? { again: 0, ms: 0, slowestGood: 0 }
    row.ms += event.durationMs
    if (answerIs('again', event.kind, event.rating)) row.again++
    if (event.rating === 'good') row.slowestGood = Math.max(row.slowestGood, event.durationMs)
    tally.set(event.cardId, row)
  }
  const missed = [...tally]
    .filter(([, row]) => row.again > 0)
    .toSorted((a, b) => b[1].again - a[1].again || b[1].ms - a[1].ms)
  if (missed.length > 0) {
    lines.push('', `Cards answered Again (${missed.length}, most first):`)
    for (const [cardId, row] of missed.slice(0, MISSED_CARDS)) {
      const card = cards.get(cardId)
      if (!card) continue
      lines.push(
        `- ${cardWhere(view, card)}: ${await textOf(card)} · Again ${row.again}× · ${seconds(row.ms)} in the session · now ${stateOf(view, cardId)}`,
      )
    }
    if (missed.length > MISSED_CARDS) lines.push(`- and ${missed.length - MISSED_CARDS} more.`)
  }
  const times = session.events.map((event) => event.durationMs).toSorted((a, b) => a - b)
  const slowFrom = Math.max(15_000, 2 * (times[Math.floor(times.length / 2)] ?? 0))
  const slow = [...tally]
    .filter(([, row]) => row.slowestGood >= slowFrom)
    .toSorted((a, b) => b[1].slowestGood - a[1].slowestGood)
  if (slow.length > 0) {
    lines.push(
      '',
      `Good answers that took over ${seconds(slowFrom)} (${slow.length}, slowest first):`,
    )
    for (const [cardId, row] of slow.slice(0, SLOW_CARDS)) {
      const card = cards.get(cardId)
      if (card)
        lines.push(
          `- ${cardWhere(view, card)}: ${await textOf(card)} · ${seconds(row.slowestGood)}`,
        )
    }
  }
  return lines.join('\n')
}

const WEAK_CARDS = 15
const LIKE_CARDS = 2
const COMPARED = 3000

function pairsOf(text: string): Set<string> {
  const letters = text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')
  const pairs = new Set<string>()
  for (let i = 0; i < letters.length - 1; i++) pairs.add(letters.slice(i, i + 2))
  return pairs
}

/** Dice's coefficient over pairs of letters, 0 to 1. */
function likeness(a: ReadonlySet<string>, b: ReadonlySet<string>): number {
  if (a.size === 0 || b.size === 0) return 0
  let shared = 0
  for (const pair of a) if (b.has(pair)) shared++
  return (2 * shared) / (a.size + b.size)
}

const ALIKE = 0.6

/** Lists the cards whose question is like each one's: they may interfere. */
export async function weakSpotsDigest(
  q: QueryContext,
  topicId: string | null,
): Promise<{ text: string; failed: number }> {
  const view = await studyView(q, { allCards: true })
  const topic = topicId ? await requireTopic(q.store, topicId) : null
  const first = addDays(view.today, -(WEAK_SPOT_DAYS - 1))
  const inScope = (card: CardRow) =>
    !topic || card.tags.some((tag) => isWithinTopic(tag, topic.path))
  const cards = new Map(view.cards.filter(inScope).map((card) => [card.id, card]))
  const recent = await q.store.range('reviews', 'at', { from: Date.parse(first) - DAY_MS })
  // Cramming aside, as `weakSpotsOf` counts them.
  const counted = recent.filter(
    (review) =>
      cards.has(review.cardId) && reviewKind(review) !== 'cram' && view.dayOf(review.at) >= first,
  )
  const failed = weakSpotsOf(recent, {
    first,
    dayOf: (at) => view.dayOf(at),
    has: (cardId) => cards.has(cardId),
  })
  const tally = new Map(failed.map((row) => [row.cardId, row]))
  const where = topic ? `the topic ${topic.path} (id ${topic.id})` : 'the whole library'
  const lines = [
    `Digest of the cards failed most in ${where} over the last ${WEAK_SPOT_DAYS} days, computed by Keiko (Again answers, learning steps included, cramming not):`,
    `- Answered Again: ${failed.length} cards, ${failed.reduce((sum, row) => sum + row.again, 0)} times in all; ${counted.length} answers on ${new Set(counted.map((review) => review.cardId)).size} cards.`,
  ]
  if (failed.length === 0) return { text: lines.join('\n'), failed: 0 }

  const weak = failed.slice(0, WEAK_CARDS).flatMap((row) => {
    const card = cards.get(row.cardId)
    return card ? [{ card, ...row }] : []
  })
  const tags = new Set(weak.flatMap(({ card }) => topicsOf(card)))
  const compared = view.cards
    .filter((card) => card.tags.some((tag) => tags.has(tag)))
    .slice(0, COMPARED)
  const notes = await q.store.getMany('notes', [...new Set(compared.map((card) => card.noteId))])
  const types = new Map<string, Awaited<ReturnType<typeof noteTypeOf>>>()
  const cueOf = new Map<string, Set<string>>()
  for (const note of notes) {
    if (!note || note.deleted) continue
    if (!types.has(note.noteTypeId))
      types.set(note.noteTypeId, await noteTypeOf(q.store, note.noteTypeId))
    const type = types.get(note.noteTypeId)
    const cue = type?.fields[0]
    cueOf.set(note.id, pairsOf(cue ? fieldText(note.fields[cue.id] ?? '', cue.format) : ''))
  }
  const textOf = noteTexts(q)
  lines.push('', 'The cards (most Again first):')
  for (const { card, again, answers, durationMs } of weak) {
    lines.push(
      `- ${cardWhere(view, card)}: ${await textOf(card)} · Again ${again}× in ${answers} answers · ${seconds(durationMs / answers)} an answer · now ${stateOf(view, card.id)}`,
    )
    const cue = cueOf.get(card.noteId)
    if (!cue) continue
    const alike = compared
      .filter(
        (other) =>
          other.noteId !== card.noteId &&
          topicsOf(other).some((t) => tags.has(t) && card.tags.includes(t)),
      )
      .map((other) => ({ other, score: likeness(cue, cueOf.get(other.noteId) ?? new Set()) }))
      .filter(({ score }) => score >= ALIKE)
      .toSorted((a, b) => b.score - a.score)
      .slice(0, LIKE_CARDS)
    for (const { other } of alike)
      lines.push(
        `  - alike: card ${other.id} (note ${other.noteId}): ${await textOf(other)}${tally.get(other.id)?.again ? ` · Again ${tally.get(other.id)!.again}×` : ''}`,
      )
  }

  const topics = (await liveTopics(q.store)).filter((row) =>
    topic ? isWithinTopic(row.path, topic.path) : tags.has(row.path),
  )
  const materials = (await q.store.all('materials')).filter((row) => !row.deleted)
  lines.push('', 'Their topics:')
  for (const row of topics.slice(0, 20)) {
    const own = materials.filter((material) => row.rowIds.includes(material.topicId))
    lines.push(
      `- ${row.path} (id ${row.id}): ${row.summary ? 'has a summary' : 'no summary'}; ${own.length === 0 ? 'no material' : `material: ${own.map((m) => `“${m.title}” (${m.kind}, id ${m.id})`).join(', ')}`}`,
    )
  }
  return { text: lines.join('\n'), failed: failed.length }
}

const OUTLIERS = 5
const COMPARED_REVIEWS = 20

export async function trendDigest(
  q: QueryContext,
  range: StatsRange,
  scope: { deckId?: string; topicId?: string },
): Promise<{
  text: string
  bucket: 'week' | 'month'
  chart: { start: string; retention: number | null }[]
}> {
  const view = await studyView(q, {})
  const { current, previous } = await periodFigures(q, range, scope)
  const summary = await statsSummaryGet.run({ range, scope }, q)
  const goal = await q.settings.get('review.retention')
  const bucket = range === 'all' ? 'month' : 'week'
  const trend = await statsRetentionGet.run({ range, scope, bucket }, q)
  const forecast = await reviewForecastGet.run({ days: 14, scope }, q)
  const deck = scope.deckId ? view.decks.get(scope.deckId) : undefined
  const topic = scope.topicId ? await requireTopic(q.store, scope.topicId) : null
  const what = deck
    ? `the deck ${deckPath(view.decks, deck.id)} (id ${deck.id}) and its subdecks`
    : topic
      ? `the topic ${topic.path} (id ${topic.id}) and its subtopics`
      : 'the whole library'
  const period = {
    '1m': ['the last 30 days', 'The 30 days before'],
    '3m': ['the last 90 days', 'The 90 days before'],
    ytd: ['the year so far', 'As many days before'],
    '1y': ['the last 365 days', 'The 365 days before'],
    all: ['all time', ''],
  }[range]
  const figures = (f: typeof current) =>
    `${f.reviews} reviews, retention ${percent(f.retention)}, ${f.minutes} min (${f.seconds === null ? '–' : `${f.seconds} s`} a review), ${f.learned} new cards studied, buttons ${gradeLine(f.grades)}`
  const lines = [
    `Digest of the Stats page for ${what}, ${period[0]}, computed by Keiko (use these numbers rather than counting):`,
    `- This period: ${figures(current)}.`,
    previous
      ? `- ${period[1]}: ${figures(previous)}.`
      : '- No earlier period to compare (all time).',
    `- Retention goal ${percent(goal)}; mature cards ${summary.mature}; streak ${summary.streak} days.`,
    `- By ${bucket} (start: retention on review cards, reviews, minutes): ${trend.map((row) => `${row.start}: ${percent(row.retention)}, ${row.reviews}, ${row.minutes}`).join('; ')}.`,
    `- Due in the next 14 days (today first, a backlog included): ${forecast.days.map((day) => day.count).join(', ')}.`,
  ]
  const settingsOf = (deckId: string) => {
    const settings = view.settingsOf(deckId)
    const preset = view.presetOf(deckId)
    return `${settings.newPerDay} new a day, ${settings.maxReviewsPerDay} reviews a day at most, desired retention ${percent(settings.desiredRetention)}${preset ? `, preset "${preset.name}"` : ''}`
  }
  if (deck) lines.push(`- The deck's settings: ${settingsOf(deck.id)}.`)
  if (!topic) {
    const inScope = deck
      ? new Set(deckSubtree([...view.decks.values()], deck.id).map((d) => d.id))
      : null
    const decks = whole(await statsByDeckGet.run({ range }, q))
      .filter((row) => (!inScope || inScope.has(row.deckId)) && row.reviews >= COMPARED_REVIEWS)
      .toSorted((a, b) => (a.retention ?? 1) - (b.retention ?? 1))
      .slice(0, OUTLIERS)
    if (decks.length > 0)
      lines.push(
        '',
        'Decks with the lowest retention in the period:',
        ...decks.map(
          (row) =>
            `- ${row.path} (id ${row.deckId}, subdecks included): retention ${percent(row.retention)}, ${row.reviews} reviews, ${row.minutes} min, ${row.cards} cards, ${Math.round(row.matureShare * 100)}% mature; ${settingsOf(row.deckId)}`,
        ),
      )
  }
  if (!deck) {
    const topics = whole(await statsByTopicGet.run({ range, sort: 'weakest' }, q))
      .filter(
        (row) => (!topic || isWithinTopic(row.path, topic.path)) && row.reviews >= COMPARED_REVIEWS,
      )
      .toSorted((a, b) => b.again - a.again)
      .slice(0, OUTLIERS)
    if (topics.length > 0)
      lines.push(
        '',
        'Topics with the most Again answers in the period (learning steps included, cramming not):',
        ...topics.map(
          (row) =>
            `- ${row.path} (id ${row.topicId}): Again ${row.again}×, retention ${percent(row.retention)}, ${row.reviews} reviews, ${row.cards} cards, mastery ${row.mastery}`,
        ),
      )
  }
  return {
    text: lines.join('\n'),
    bucket,
    chart: trend.map((row) => ({ start: row.start, retention: row.retention })),
  }
}

/** Accents, separators and a plural `s` left out of each level (paths are lowercase already). */
function nameKey(path: string): string {
  return path
    .split('::')
    .map((level) =>
      level
        .normalize('NFKD')
        .replace(/\p{M}/gu, '')
        .replace(/[-_.]+/g, '')
        // A plural: boxes, branches; cycles, verbs (not class).
        .replace(/(?<=\p{L}{2}(?:s|x|z|ch|sh))es$/u, '')
        .replace(/(?<=\p{L}{3}[^s])s$/u, ''),
    )
    .join('::')
}

function edits(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const next = [i]
    for (let j = 1; j <= b.length; j++)
      next[j] = Math.min(
        row[j]! + 1,
        next[j - 1]! + 1,
        row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1),
      )
    row = next
  }
  return row[b.length]!
}

/** `Map.groupBy` is past ES2023. */
function groupedBy<T>(items: readonly T[], key: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>()
  for (const item of items) groups.set(key(item), [...(groups.get(key(item)) ?? []), item])
  return groups
}

const LISTED_TOPICS = 1000

export async function tagsDigest(q: QueryContext): Promise<string> {
  const topics = (await liveTopics(q.store)).toSorted((a, b) => a.path.localeCompare(b.path))
  const own = new Map<string, number>()
  const within = new Map<string, number>()
  for (const card of await liveCards(q.store)) {
    const reached = new Set<string>()
    for (const tag of card.tags) {
      own.set(tag, (own.get(tag) ?? 0) + 1)
      for (const path of topicLineage(tag)) reached.add(path)
    }
    for (const path of reached) within.set(path, (within.get(path) ?? 0) + 1)
  }
  // Material in any of a topic's rows is its.
  const topicOf = new Map(
    topics.flatMap((topic) => topic.rowIds.map((id) => [id, topic.id] as const)),
  )
  const material = new Map<string, number>()
  for (const row of await q.store.all('materials')) {
    const topicId = topicOf.get(row.topicId)
    if (!row.deleted && topicId) material.set(topicId, (material.get(topicId) ?? 0) + 1)
  }

  const lines = [
    `Digest of the user's ${topics.length} topics, computed by Keiko (path, id, its own cards / with its subtopics', material, summary):`,
    ...topics.slice(0, LISTED_TOPICS).map((topic) => {
      const parts = [`${own.get(topic.path) ?? 0} / ${within.get(topic.path) ?? 0} cards`]
      if (material.get(topic.id)) parts.push(`${material.get(topic.id)} material`)
      if (topic.summary) parts.push('summary')
      return `- ${topic.path} (${topic.id}): ${parts.join(', ')}`
    }),
  ]
  if (topics.length > LISTED_TOPICS)
    lines.push(`- and ${topics.length - LISTED_TOPICS} more (topic_list reads them).`)

  const byKey = groupedBy(topics, (topic) => nameKey(topic.path))
  const same = [...byKey.values()].filter((group) => group.length > 1)
  const grouped = new Set(same.flat().map((topic) => topic.id))
  // A letter or two apart, under one parent: a typo or a variant (long names may differ more).
  const near: [string, string][] = []
  const byParent = groupedBy(
    topics.filter((topic) => !grouped.has(topic.id)),
    (topic) => nameKey(topic.path.split('::').slice(0, -1).join('::')),
  )
  for (const siblings of byParent.values()) {
    const leaves = siblings.map((topic) => ({
      topic,
      leaf: nameKey(topic.path.split('::').at(-1)!),
    }))
    for (const [i, a] of leaves.entries())
      for (const b of leaves.slice(i + 1)) {
        const shorter = Math.min(a.leaf.length, b.leaf.length)
        if (shorter < 4 || Math.abs(a.leaf.length - b.leaf.length) > 2) continue
        if (edits(a.leaf, b.leaf) <= (shorter >= 8 ? 2 : 1)) near.push([a.topic.path, b.topic.path])
      }
  }
  lines.push('', 'Likely duplicates:')
  if (same.length === 0 && near.length === 0) lines.push('- none found by name.')
  for (const group of same)
    lines.push(
      `- one name but for separators, accents or plural: ${group.map((topic) => topic.path).join(' · ')}`,
    )
  for (const [a, b] of near) lines.push(`- nearly the same name: ${a} · ${b}`)

  // A topic no card is tagged with stays only for what's in it (material, a summary, a title, a
  // pin); one with nothing goes by itself.
  const cardless = topics.filter((topic) => !topic.tagged)
  lines.push(
    '',
    cardless.length === 0
      ? 'Topics no card is tagged with (kept for their material, summary, title or pin): none.'
      : `Topics no card is tagged with (kept for their material, summary, title or pin): ${cardless.map((topic) => topic.path).join(', ')}`,
  )
  return lines.join('\n')
}
