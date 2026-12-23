import type { ReadTables } from '@keiko/core'
import { z } from 'zod'
import { entityId } from '../content/lookup.ts'
import { statsRanges, type StatsRange } from '../ui/types.ts'

export const STATS_LAYOUT = 'stats.layout'
export const STATS_COLUMNS = 4
export const MAX_STATS_CARDS = 50

export const statsCardKinds = [
  'figures',
  'history',
  'reviews',
  'retention',
  'time',
  'forecast',
  'answers',
  'hours',
  'stages',
  'intervals',
  'decks',
  'topics',
  'weakestTopics',
  'hardestCards',
] as const
export type StatsCardKind = (typeof statsCardKinds)[number]

export const statsFigures = ['reviews', 'retention', 'time', 'learned', 'streak'] as const
export type StatsFigure = (typeof statsFigures)[number]

export const statsBuckets = ['day', 'week', 'month'] as const
const statsCharts = ['bars', 'line', 'donut', 'split', 'table'] as const
type StatsChart = (typeof statsCharts)[number]
const seriesCharts = ['bars', 'line'] as const
const shareCharts = ['bars', 'donut', 'split'] as const
const rankingCharts = ['table', 'bars'] as const
export const statsCardCharts: Partial<Record<StatsCardKind, readonly StatsChart[]>> = {
  reviews: seriesCharts,
  time: seriesCharts,
  forecast: seriesCharts,
  answers: shareCharts,
  stages: shareCharts,
  decks: rankingCharts,
  topics: rankingCharts,
}
export const statsCardDays = [7, 14, 30, 90] as const
export const statsCardRows = [5, 10, 20] as const
export const statsCardSorts = {
  decks: ['name', 'reviews', 'retention', 'minutes', 'mature'],
  topics: ['name', 'retention', 'again', 'weakest'],
} as const
type StatsCardSort = (typeof statsCardSorts)['decks' | 'topics'][number]

const optionSchemas = {
  range: z.enum(statsRanges).describe("The card's own period. Unset: the page's."),
  scope: z
    .union([
      z.strictObject({}),
      z.strictObject({ deckId: entityId }),
      z.strictObject({ topicId: entityId }),
    ])
    .describe("The card's own deck or topic, {} for everything. Unset: the page's."),
  figures: z
    .array(z.enum(statsFigures))
    .min(1)
    .refine((list) => new Set(list).size === list.length, 'Each figure once')
    .describe('Which figures, in order. One alone shows large.'),
  bucket: z.enum(statsBuckets).describe('One point per day, week or month.'),
  chart: z
    .enum(statsCharts)
    .describe(
      'reviews, time, forecast: bars or line. answers, stages: bars, donut or split (one divided bar). decks, topics: table or bars.',
    ),
  days: z.literal(statsCardDays).describe('How many days it shows.'),
  sort: z.enum(['name', 'reviews', 'retention', 'minutes', 'mature', 'again', 'weakest']),
  descending: z.boolean(),
  rows: z
    .literal(statsCardRows)
    .describe('Only the first rows. Unset: all of them (hardestCards: the first 10).'),
}
type OptionName = keyof typeof optionSchemas

const sizeSchemas = {
  width: z.number().int().min(1).max(STATS_COLUMNS).describe('In columns, of 4.'),
  height: z.number().int().min(1).max(6).describe('In rows of the grid.'),
}
const title = z.string().trim().min(1).max(80).describe('Its own title. Unset: its kind’s.')

export interface StatsCard {
  id: string
  kind: StatsCardKind
  width: number
  height: number
  title?: string
  range?: StatsRange
  scope?: { deckId?: string; topicId?: string }
  figures?: StatsFigure[]
  bucket?: (typeof statsBuckets)[number]
  chart?: StatsChart
  days?: (typeof statsCardDays)[number]
  sort?: StatsCardSort
  descending?: boolean
  rows?: (typeof statsCardRows)[number]
}

interface KindSpec {
  options: readonly OptionName[]
  width: { min: number; start: number }
  height: { min: number; max: number; start: number }
  starts?: Partial<StatsCard>
}

export const statsCardSpecs: Record<StatsCardKind, KindSpec> = {
  figures: {
    options: ['range', 'scope', 'figures'],
    width: { min: 1, start: 4 },
    height: { min: 1, max: 1, start: 1 },
    starts: { figures: [...statsFigures] },
  },
  history: {
    options: ['range', 'scope'],
    width: { min: 1, start: 4 },
    height: { min: 2, max: 2, start: 2 },
  },
  reviews: {
    options: ['range', 'scope', 'bucket', 'chart'],
    width: { min: 1, start: 2 },
    height: { min: 2, max: 4, start: 2 },
    starts: { bucket: 'week', chart: 'bars' },
  },
  retention: {
    options: ['range', 'scope', 'bucket'],
    width: { min: 1, start: 2 },
    height: { min: 2, max: 4, start: 2 },
  },
  time: {
    options: ['scope', 'days', 'chart'],
    width: { min: 1, start: 2 },
    height: { min: 2, max: 4, start: 2 },
    starts: { days: 14, chart: 'bars' },
  },
  forecast: {
    options: ['scope', 'days', 'chart'],
    width: { min: 1, start: 2 },
    height: { min: 2, max: 4, start: 2 },
    starts: { days: 30, chart: 'bars' },
  },
  answers: {
    options: ['range', 'scope', 'chart'],
    width: { min: 1, start: 2 },
    height: { min: 2, max: 2, start: 2 },
    starts: { chart: 'bars' },
  },
  hours: {
    options: ['range', 'scope'],
    width: { min: 1, start: 2 },
    height: { min: 2, max: 4, start: 2 },
  },
  stages: {
    options: ['scope', 'chart'],
    width: { min: 1, start: 2 },
    height: { min: 2, max: 2, start: 2 },
    starts: { chart: 'bars' },
  },
  intervals: {
    options: ['scope'],
    width: { min: 1, start: 2 },
    height: { min: 2, max: 4, start: 2 },
  },
  decks: {
    options: ['range', 'chart', 'sort', 'descending', 'rows'],
    width: { min: 2, start: 4 },
    height: { min: 2, max: 6, start: 5 },
    starts: { chart: 'table', sort: 'reviews', descending: true },
  },
  topics: {
    options: ['range', 'chart', 'sort', 'descending', 'rows'],
    width: { min: 2, start: 4 },
    height: { min: 2, max: 6, start: 5 },
    starts: { chart: 'table', sort: 'weakest', descending: false },
  },
  weakestTopics: {
    options: ['range', 'rows'],
    width: { min: 1, start: 2 },
    height: { min: 2, max: 6, start: 3 },
    starts: { rows: 5 },
  },
  hardestCards: {
    options: ['scope', 'rows'],
    width: { min: 1, start: 2 },
    height: { min: 2, max: 6, start: 3 },
    starts: { rows: 10 },
  },
}

const optional = <S extends Record<string, z.ZodType>>(shape: S) =>
  z.object(shape).partial() as z.ZodObject<{ [K in keyof S]: z.ZodOptional<S[K]> }>
const clearable = <S extends Record<string, z.ZodType>>(shape: S) =>
  z.object(
    Object.fromEntries(
      Object.entries(shape).map(([name, schema]) => [name, schema.nullable().optional()]),
    ) as { [K in keyof S]: z.ZodOptional<z.ZodNullable<S[K]>> },
  )

export const newStatsCard = optional({ title, ...sizeSchemas, ...optionSchemas }).extend({
  kind: z.enum(statsCardKinds),
})
export const statsCardChanges = optional(sizeSchemas).extend(
  clearable({ title, ...optionSchemas }).shape,
)

export const wholeStatsCard = newStatsCard
  .extend({ id: z.string().min(1), width: sizeSchemas.width, height: sizeSchemas.height })
  .strict() as unknown as z.ZodType<StatsCard, StatsCard>
const storedLayout = z.object({ cards: z.array(z.unknown()) })

export function statsCardProblem(card: StatsCard): string | null {
  const spec = statsCardSpecs[card.kind]
  const known = new Set<string>(['id', 'kind', 'width', 'height', 'title', ...spec.options])
  const foreign = Object.keys(card).filter((name) => !known.has(name))
  if (foreign.length > 0) return `A ${card.kind} card has no ${foreign.join(', ')}`
  if (card.width < spec.width.min)
    return `A ${card.kind} card is ${spec.width.min} columns at least`
  if (card.height < spec.height.min || card.height > spec.height.max)
    return `A ${card.kind} card is ${spec.height.min} to ${spec.height.max} rows high`
  if (card.kind === 'figures' && !card.figures) return 'A figures card names its figures'
  const charts = statsCardCharts[card.kind] ?? []
  if (card.chart && !charts.includes(card.chart))
    return `A ${card.kind} card is drawn as ${charts.join(', ')}`
  if (card.sort) {
    const sorts: readonly string[] = statsCardSorts[card.kind as keyof typeof statsCardSorts]
    if (!sorts.includes(card.sort)) return `A ${card.kind} card sorts by ${sorts.join(', ')}`
  }
  return null
}

export function startingStatsCard(kind: StatsCardKind): Omit<StatsCard, 'id'> {
  const { width, height, starts } = statsCardSpecs[kind]
  return { kind, width: width.start, height: height.start, ...starts }
}

const defaultStatsCards: readonly StatsCard[] = (
  ['figures', 'history', 'retention', 'forecast', 'time', 'answers', 'decks', 'topics'] as const
).map((kind) => ({ id: kind, ...startingStatsCard(kind) }))

export const phoneStatsCards: readonly StatsCard[] = [
  {
    id: 'figures',
    ...startingStatsCard('figures'),
    figures: ['reviews', 'retention', 'time', 'streak'],
  },
  { id: 'history', ...startingStatsCard('history') },
  { id: 'forecast', ...startingStatsCard('forecast'), days: 14 },
  { id: 'weakestTopics', ...startingStatsCard('weakestTopics') },
]

export interface StoredStatsCard {
  id: string | null
  raw: unknown
  card: StatsCard | null
}

function readCard(raw: unknown): StoredStatsCard {
  const id = z.object({ id: z.string().min(1) }).safeParse(raw)
  const parsed = wholeStatsCard.safeParse(raw)
  const card = parsed.success ? parsed.data : null
  return {
    id: id.success ? id.data.id : null,
    raw,
    card: card && statsCardProblem(card) === null ? card : null,
  }
}

export async function readStatsLayout(
  store: ReadTables,
): Promise<{ custom: boolean; cards: StoredStatsCard[] }> {
  const stored = storedLayout.safeParse((await store.get('settings', STATS_LAYOUT))?.value)
  return stored.success
    ? { custom: true, cards: stored.data.cards.map(readCard) }
    : { custom: false, cards: defaultStatsCards.map((card) => readCard(card)) }
}
