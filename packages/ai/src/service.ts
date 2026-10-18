import { fingerprintOf, type Fingerprint } from './fingerprint.ts'
import { createAnthropic } from './anthropic.ts'
import { defaultModels, modelFor, modelOf, models, type Model } from './models.ts'
import { createOpenai } from './openai.ts'
import {
  AiError,
  providerIds,
  type Feature,
  type Fetch,
  type Provider,
  type ProviderId,
  type Request,
  type Signal,
  type StreamEvent,
  type Usage,
} from './types.ts'

/** One request, as the device's request log keeps it (architecture/ai.md §8). */
export interface LoggedRequest {
  id: string
  /** When it started, ms. */
  at: number
  feature: Feature
  provider: ProviderId
  model: string
  /** What it was about ("Card · Why does…", "Chat · Make these easier"). */
  context: string
  /** The chat it answered in, when it did. */
  chatId?: string
  /** What it sent, in short hashes: what changed when it missed the cache (`prefixChange`). */
  fingerprint?: Fingerprint
  /** The task's instructions and their version (`chat@1`), when a task made it. */
  task?: string
  usage: Usage
  durationMs: number
  outcome: 'done' | 'error' | 'stopped'
  error?: string
}

/** Where a device keeps its keys and its request log: its own, never synced. */
export interface AiStorage {
  keys(): Promise<Partial<Record<ProviderId, string>>>
  /** Stores a provider's key, or removes it (null). */
  setKey(provider: ProviderId, key: string | null): Promise<void>
  /** Requests from `since` (ms) on, newest first (the last added first among those at one time). */
  requests(since: number): Promise<LoggedRequest[]>
  addRequest(request: LoggedRequest): Promise<void>
  /** Drops requests made before `before` (ms). */
  dropRequests(before: number): Promise<void>
}

/** How long the request log keeps a request (owner's choice, 2026-10-14). */
export const LOG_DAYS = 365

/** A provider connected on this device, its key shown by its end only. */
export interface Connection {
  provider: ProviderId
  /** The key's last 4 characters. */
  hint: string
}

export interface AiOptions {
  storage: AiStorage
  /** The providers; by default the real ones over `fetch`. Tests pass fakes. */
  providers?: Partial<Record<ProviderId, Provider>>
  fetch?: Fetch
  now?: () => number
  id?: () => string
}

/**
 * The AI on this device: its connected providers (keys kept here, never synced), the models
 * they offer, streaming requests through them, and the log of every request.
 */
export function createAi(options: AiOptions) {
  const { storage } = options
  const now = options.now ?? (() => Date.now())
  let counter = 0
  const id = options.id ?? (() => `${now().toString(36)}-${(counter++).toString(36)}`)
  const providers: Record<ProviderId, Provider> = {
    anthropic: options.providers?.anthropic ?? createAnthropic(options.fetch),
    openai: options.providers?.openai ?? createOpenai(options.fetch),
  }

  const connected = async () => {
    const keys = await storage.keys()
    return providerIds.filter((provider) => keys[provider])
  }

  return {
    async connections(): Promise<Connection[]> {
      const keys = await storage.keys()
      return providerIds.flatMap((provider) => {
        const key = keys[provider]
        return key ? [{ provider, hint: key.slice(-4) }] : []
      })
    },

    /** Checks a key with its provider, then keeps it on this device; a refused one isn't kept. */
    async connect(provider: ProviderId, key: string): Promise<void> {
      const trimmed = key.trim()
      if (!trimmed) throw new AiError('key', 'Enter an API key')
      await providers[provider].check(trimmed)
      await storage.setKey(provider, trimmed)
    },

    async disconnect(provider: ProviderId): Promise<void> {
      await storage.setKey(provider, null)
    },

    /** The models of the providers connected here. */
    async models(): Promise<Model[]> {
      const here = await connected()
      return models.filter((model) => here.includes(model.provider))
    },

    /**
     * The model `feature` uses on this device (see `modelFor`), or null without a provider; with
     * `provider`, that provider's default, if it's connected.
     */
    async modelFor(
      feature: Feature,
      chosen: Partial<Record<Feature, string | null>>,
      provider?: ProviderId,
    ) {
      const here = await connected()
      if (provider) return here.includes(provider) ? modelOf(defaultModels[provider])! : null
      return modelFor(feature, chosen, here)
    },

    /**
     * Streams an answer and logs the request once it ends (done, failed or stopped). Throws an
     * `AiError` when the model's provider isn't connected here.
     */
    async *stream(
      feature: Feature,
      request: Request,
      call: { context: string; task?: string; chatId?: string; signal?: Signal },
    ): AsyncIterable<StreamEvent> {
      const model = modelOf(request.model)
      if (!model) throw new AiError('failed', `Keiko doesn't offer ${request.model}`)
      const key = (await storage.keys())[model.provider]
      if (!key)
        throw new AiError(
          'key',
          `Connect ${model.provider === 'anthropic' ? 'Anthropic' : 'OpenAI'} first`,
        )
      const started = now()
      let usage: Usage = { input: 0, output: 0, cached: 0, cacheWrite: 0 }
      let outcome: LoggedRequest['outcome'] = 'done'
      let error: string | undefined
      try {
        for await (const event of providers[model.provider].stream(key, request, call.signal)) {
          if (event.type === 'usage') usage = event.usage
          if (event.type === 'end' && event.reason === 'stopped') outcome = 'stopped'
          yield event
        }
      } catch (caught) {
        outcome = 'error'
        error = caught instanceof Error ? caught.message : String(caught)
        throw caught
      } finally {
        await storage.addRequest({
          id: id(),
          at: started,
          feature,
          provider: model.provider,
          model: model.id,
          context: call.context,
          ...(call.chatId ? { chatId: call.chatId } : {}),
          fingerprint: fingerprintOf(request),
          ...(call.task ? { task: call.task } : {}),
          usage,
          durationMs: now() - started,
          outcome,
          ...(error ? { error } : {}),
        })
        await storage.dropRequests(now() - LOG_DAYS * 24 * 60 * 60 * 1000)
      }
    },

    /** Requests from `since` (ms) on, newest first. */
    requests(since: number): Promise<LoggedRequest[]> {
      return storage.requests(since)
    },
  }
}

export type Ai = ReturnType<typeof createAi>

/** Keys and log in memory: tests, and a device without storage. */
export function memoryAiStorage(): AiStorage {
  const keys: Partial<Record<ProviderId, string>> = {}
  let log: LoggedRequest[] = []
  return {
    keys: async () => ({ ...keys }),
    async setKey(provider, key) {
      if (key === null) delete keys[provider]
      else keys[provider] = key
    },
    requests: async (since) =>
      // Newest first, those started the same millisecond too (the last added first).
      log
        .toReversed()
        .filter((entry) => entry.at >= since)
        .toSorted((a, b) => b.at - a.at),
    async addRequest(request) {
      log.push(JSON.parse(JSON.stringify(request)) as typeof request)
    },
    async dropRequests(before) {
      log = log.filter((entry) => entry.at >= before)
    },
  }
}
