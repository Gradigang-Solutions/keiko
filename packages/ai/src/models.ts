import {
  reasoningLevels,
  type Feature,
  type ProviderId,
  type Reasoning,
  type Usage,
} from './types.ts'

/** USD per million tokens. `long`: other prices for input over `over` tokens. */
export interface Price {
  input: number
  write: number
  writeHour: number
  read: number
  output: number
  long?: { over: number } & Omit<Price, 'long'>
}

/** Prices change: taken from the providers' pages on this date. */
export const PRICES_AS_OF = '2026-10-18'

/** Only models known to stream, reason, call tools and search; `files`: reads PDFs itself. */
export interface Model {
  id: string
  provider: ProviderId
  name: string
  short?: string
  files: boolean
  efforts: readonly Reasoning[]
  price: Price
}

/** Brands: never translated. */
export const providerNames: Record<ProviderId, string> = {
  anthropic: 'Anthropic',
  openai: 'OpenAI',
}

/** Cheapest first within a provider. */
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

export const defaultModels: Record<ProviderId, string> = {
  anthropic: 'claude-haiku-5-5',
  openai: 'gpt-6-luna',
}

export const modelOf = (id: string): Model | undefined => models.find((model) => model.id === id)

/** The chosen one if its provider is connected, else the first connected provider's default. */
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

const perToken = (perMillion: number) => perMillion / 1_000_000

export interface Cost {
  input: number
  write: number
  read: number
  output: number
}

/** An estimate at list prices; null for a model no longer offered. */
export function costOf(modelId: string, usage: Usage): Cost | null {
  const model = modelOf(modelId)
  if (!model) return null
  // Older log entries lack some counts.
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
