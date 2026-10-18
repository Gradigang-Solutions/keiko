/** The providers Keiko supports (architecture/ai.md §3). */
export const providerIds = ['anthropic', 'openai'] as const
export type ProviderId = (typeof providerIds)[number]

/**
 * How much a model reasons before answering: both providers' own values (Anthropic's `effort`,
 * OpenAI's `reasoning.effort`); each names them its own way in the interface.
 */
export const reasoningLevels = ['low', 'medium', 'high', 'xhigh', 'max'] as const
export type Reasoning = (typeof reasoningLevels)[number]

/** What a piece of work is, for the model it uses and the request log. */
export type Feature = 'explain' | 'chat' | 'generation' | 'test'

/** One part of a message. */
export type Part =
  | { type: 'text'; text: string }
  /** A picture, base64. */
  | { type: 'image'; mediaType: string; data: string }
  /** A PDF, base64; `text` is its text, for a model that doesn't read files. */
  | { type: 'document'; title: string; data: string; text: string }
  /** A tool the model called (assistant messages). */
  | { type: 'toolCall'; id: string; name: string; input: unknown }
  /** What a tool answered (user messages). */
  | { type: 'toolResult'; id: string; content: string; error?: boolean }
  /**
   * What a provider needs back verbatim on the next request (its thinking, search results, the
   * output items of a response): never read outside that provider.
   */
  | { type: 'opaque'; provider: ProviderId; data: unknown }

export interface Message {
  role: 'user' | 'assistant'
  parts: Part[]
}

/**
 * A tool the model may call: its parameters as JSON Schema. `deferred`: loaded only when the model
 * looks for it (Anthropic's tool search), so it costs nothing until then; a provider that can't
 * defer sends it loaded.
 */
export interface Tool {
  name: string
  description: string
  parameters: Record<string, unknown>
  deferred?: boolean
}

export interface Request {
  model: string
  /** The instructions (system prompt). */
  instructions: string
  messages: Message[]
  tools?: Tool[]
  reasoning?: Reasoning
  /** The provider's own web search (off unless asked: architecture/ai.md §4). */
  webSearch?: boolean
  /** The most the answer may take, thinking included. */
  maxOutputTokens?: number
}

/** Tokens as the provider reports them. */
export interface Usage {
  input: number
  output: number
  /** Input read from the provider's cache (part of `input`). */
  cached: number
  /** Input written to the provider's cache (part of `input`): billed above the base price. */
  cacheWrite: number
  /** Of `cacheWrite`, what's kept an hour (Anthropic's instructions): billed higher still. */
  cacheWriteHour?: number
}

/**
 * Why an answer ended. `paused`: the provider paused a long turn (its own web search), to go on
 * when the conversation is sent again.
 */
export type EndReason = 'done' | 'toolCalls' | 'paused' | 'maxTokens' | 'refused' | 'stopped'

/** What a provider streams back, in order. */
export type StreamEvent =
  | { type: 'text'; text: string }
  /** A piece of the summary of the model's reasoning. */
  | { type: 'reasoning'; text: string }
  | { type: 'toolCall'; id: string; name: string; input: unknown }
  /** A web search the provider ran. */
  | { type: 'search'; query: string }
  /** A web source the answer cites. */
  | { type: 'source'; url: string; title: string }
  /** The assistant's message, as it goes back in the next request. */
  | { type: 'message'; message: Message }
  | { type: 'usage'; usage: Usage }
  | { type: 'end'; reason: EndReason }

/** A provider or request failure, with what to tell the user. */
export class AiError extends Error {
  readonly kind: 'key' | 'rateLimit' | 'overloaded' | 'refused' | 'network' | 'failed'
  readonly status: number | null
  constructor(kind: AiError['kind'], message: string, status: number | null = null) {
    super(message)
    this.name = 'AiError'
    this.kind = kind
    this.status = status
  }
}

/** What `fetch` gives back, as far as the providers read it (packages here have no DOM types). */
export interface FetchResponse {
  ok: boolean
  status: number
  text(): Promise<string>
  body: {
    getReader(): {
      read(): Promise<{ done: boolean; value?: Uint8Array }>
      cancel?(): Promise<void>
    }
  } | null
}

/** The part of `AbortSignal` the providers use. */
export interface Signal {
  readonly aborted: boolean
}

export type Fetch = (
  url: string,
  init: { method: string; headers: Record<string, string>; body?: string; signal?: Signal },
) => Promise<FetchResponse>

/** One provider, over its own API. */
export interface Provider {
  id: ProviderId
  /** Checks a key with a free request (the provider's model list); throws `AiError` if refused. */
  check(key: string): Promise<void>
  /** Streams an answer; `signal` stops it (the last event is then an end, `stopped`). */
  stream(key: string, request: Request, signal?: Signal): AsyncIterable<StreamEvent>
}
