import {
  reasoningLevels,
  type Feature,
  type ProviderId,
  type Reasoning,
  type Usage,
} from './types.ts'

/**
 * A model's list prices, in USD per million tokens: input, cache writes (kept 5 minutes, and an
 * hour), cache reads, output. `long`: other prices for a request whose input is over `over` tokens.
 */
export interface Price {
  input: number
  write: number
  writeHour: number
  read: number
  output: number
  long?: { over: number } & Omit<Price, 'long'>
}

/** When the prices below were taken from the providers' pricing pages (they change). */
export const PRICES_AS_OF = '2026-10-18'

/**
 * A model Keiko offers: only those known to stream, reason, call tools and search the web
 * (architecture/ai.md §3). `files`: reads PDFs itself; otherwise a document is sent as its text
 * (none of today's need it).
 */
export interface Model {
  id: string
  provider: ProviderId
  name: string
  /** Its name without the provider's, where the composer has little room (`Haiku 5.5`). */
  short?: string
  files: boolean
  /** The reasoning levels it takes (a model that offers fewer lists those). */
  efforts: readonly Reasoning[]
  price: Price
}

/** Providers by their own names (brands: never translated). */
export const providerNames: Record<ProviderId, string> = {
  anthropic: 'Anthropic',
  openai: 'OpenAI',
}

/** The curated list, updated as providers release models; cheapest first within a provider. */
const all = reasoningLevels

export const models: readonly Model[] = [
  {
    id: 'claude-haiku-5-5',
    provider: 'anthropic',
    name: 'Claude Haiku 5.5',
    short: 'Haiku 5.5',
    files: true,
    efforts: all,
    price: {
      input: 0.1,
      write: 0.125,
      writeHour: 0.2,
      read: 0.01,
      output: 0.5,
      long: { over: 100_000, input: 0.5, write: 0.625, writeHour: 1, read: 0.05, output: 2.5 },
    },
  },
  {
    id: 'claude-sonnet-5-5',
    provider: 'anthropic',
    name: 'Claude Sonnet 5.5',
    short: 'Sonnet 5.5',
    files: true,
    efforts: all,
    price: { input: 2, write: 2.5, writeHour: 4, read: 0.1, output: 10 },
  },
  {
    id: 'claude-opus-5-5',
    provider: 'anthropic',
    name: 'Claude Opus 5.5',
    short: 'Opus 5.5',
    files: true,
    efforts: all,
    price: { input: 4, write: 5, writeHour: 8, read: 0.2, output: 20 },
  },
  {
    id: 'claude-fable-5-1',
    provider: 'anthropic',
    name: 'Claude Fable 5.1',
    short: 'Fable 5.1',
    files: true,
    efforts: all,
    price: { input: 10, write: 12.5, writeHour: 20, read: 0.25, output: 50 },
  },
  {
    id: 'gpt-6-luna',
    provider: 'openai',
    name: 'GPT-6 Luna',
    files: true,
    efforts: all,
    price: {
      input: 0.1,
      write: 0.125,
      writeHour: 0.125,
      read: 0.01,
      output: 0.5,
      long: { over: 272_000, input: 0.2, write: 0.25, writeHour: 0.25, read: 0.02, output: 0.75 },
    },
  },
  {
    id: 'gpt-6.1-sol',
    provider: 'openai',
    name: 'GPT-6.1 Sol',
    files: true,
    efforts: all,
    price: {
      input: 2,
      write: 2.5,
      writeHour: 2.5,
      read: 0.1,
      output: 10,
      long: { over: 272_000, input: 4, write: 5, writeHour: 5, read: 0.2, output: 15 },
    },
  },
  {
    id: 'gpt-6-astra',
    provider: 'openai',
    name: 'GPT-6 Astra',
    files: true,
    efforts: all,
    price: {
      input: 10,
      write: 12.5,
      writeHour: 12.5,
      read: 1,
      output: 50,
      long: { over: 272_000, input: 20, write: 25, writeHour: 25, read: 2, output: 75 },
    },
  },
]

/** Each provider's default for every kind of work: its cheapest (owner's choice, 2026-10-14). */
export const defaultModels: Record<ProviderId, string> = {
  anthropic: 'claude-haiku-5-5',
  openai: 'gpt-6-luna',
}

export const modelOf = (id: string): Model | undefined => models.find((model) => model.id === id)

/**
 * The model for `feature` on this device: the one chosen, when its provider is connected here,
 * else the default of the first connected provider (Anthropic first); null when none is.
 */
export function modelFor(
  feature: Feature,
  chosen: Partial<Record<Feature, string | null>>,
  connected: readonly ProviderId[],
): Model | null {
  const picked = modelOf(chosen[feature] ?? '')
  if (picked && connected.includes(picked.provider)) return picked
  const provider = (['anthropic', 'openai'] as const).find((id) => connected.includes(id))
  return provider ? modelOf(defaultModels[provider])! : null
}

/** A price per million tokens, per token. */
const perToken = (perMillion: number) => perMillion / 1_000_000

/** What a request cost, in USD, by what it was charged for (list prices, `PRICES_AS_OF`). */
export interface Cost {
  input: number
  write: number
  read: number
  output: number
}

/**
 * What a request with `usage` cost on `model` at its list prices: its input not read from the
 * cache, its cache writes (those kept an hour at their price), its cache reads, its output. Null
 * for a model Keiko no longer offers. An estimate: the provider's dashboard has the bill.
 */
export function costOf(modelId: string, usage: Usage): Cost | null {
  const model = modelOf(modelId)
  if (!model) return null
  // Counts a request was logged without (cache writes, before they were recorded) are none.
  const input = usage.input ?? 0
  const cached = usage.cached ?? 0
  const written = usage.cacheWrite ?? 0
  const { long, ...base } = model.price
  const price = long && input > long.over ? long : base
  const hour = Math.min(usage.cacheWriteHour ?? 0, written)
  const fresh = Math.max(0, input - cached - written)
  return {
    input: fresh * perToken(price.input),
    write: (written - hour) * perToken(price.write) + hour * perToken(price.writeHour),
    read: cached * perToken(price.read),
    output: (usage.output ?? 0) * perToken(price.output),
  }
}
