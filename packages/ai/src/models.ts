import { reasoningLevels, type Feature, type ProviderId, type Reasoning } from './types.ts'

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
  },
  {
    id: 'claude-sonnet-5-5',
    provider: 'anthropic',
    name: 'Claude Sonnet 5.5',
    short: 'Sonnet 5.5',
    files: true,
    efforts: all,
  },
  {
    id: 'claude-opus-5-5',
    provider: 'anthropic',
    name: 'Claude Opus 5.5',
    short: 'Opus 5.5',
    files: true,
    efforts: all,
  },
  {
    id: 'claude-fable-5-1',
    provider: 'anthropic',
    name: 'Claude Fable 5.1',
    short: 'Fable 5.1',
    files: true,
    efforts: all,
  },
  { id: 'gpt-6-luna', provider: 'openai', name: 'GPT-6 Luna', files: true, efforts: all },
  { id: 'gpt-6.1-sol', provider: 'openai', name: 'GPT-6.1 Sol', files: true, efforts: all },
  { id: 'gpt-6-astra', provider: 'openai', name: 'GPT-6 Astra', files: true, efforts: all },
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
