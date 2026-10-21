export const providerIds = ['anthropic', 'openai'] as const
export type ProviderId = (typeof providerIds)[number]

/** Both providers' own values (Anthropic's `effort`, OpenAI's `reasoning.effort`). */
export const reasoningLevels = ['low', 'medium', 'high', 'xhigh', 'max'] as const
export type Reasoning = (typeof reasoningLevels)[number]

/** Anthropic's default cache lifetime; each later message writes it again. */
export const CONVERSATION_CACHE_MS = 5 * 60 * 1000

export type Feature = 'explain' | 'chat' | 'generation' | 'test'

/** For the interface only: a provider never sees it. A refusal is the result's `error`. */
export interface ToolResultInfo {
  kind: 'read' | 'proposed' | 'applied' | 'checked'
  count?: number
  proposalId?: string
  itemId?: string
  material?: { id: string; title: string }
}

export type Part =
  | { type: 'text'; text: string }
  /** Base64. */
  | { type: 'image'; mediaType: string; data: string }
  /** Base64; `text` is for a model that doesn't read files. */
  | { type: 'document'; title: string; data: string; text: string }
  | { type: 'toolCall'; id: string; name: string; input: unknown }
  /** `info` is for the interface, never sent. */
  | { type: 'toolResult'; id: string; content: string; error?: boolean; info?: ToolResultInfo }
  /** Sent back verbatim to its provider on the next request; never read elsewhere. */
  | { type: 'opaque'; provider: ProviderId; data: unknown }

export interface Message {
  role: 'user' | 'assistant'
  parts: Part[]
}

/** `deferred`: loaded when the model searches for it (Anthropic's tool search), else sent loaded. */
export interface Tool {
  name: string
  description: string
  parameters: Record<string, unknown>
  deferred?: boolean
}

export interface Request {
  model: string
  instructions: string
  messages: Message[]
  tools?: Tool[]
  reasoning?: Reasoning
  webSearch?: boolean
  /** Thinking included. */
  maxOutputTokens?: number
}

export interface Usage {
  input: number
  output: number
  /** Part of `input`. */
  cached: number
  /** Part of `input`; billed above the base price. */
  cacheWrite: number
  /** Of `cacheWrite`, what's kept an hour: billed higher still. */
  cacheWriteHour?: number
}

/** `paused`: the provider paused a long turn (its web search); sending the conversation again resumes it. */
export type EndReason = 'done' | 'toolCalls' | 'paused' | 'maxTokens' | 'refused' | 'stopped'

export type StreamEvent =
  | { type: 'text'; text: string }
  | { type: 'reasoning'; text: string }
  | { type: 'toolCall'; id: string; name: string; input: unknown }
  | { type: 'search'; query: string }
  | { type: 'source'; url: string; title: string }
  | { type: 'message'; message: Message }
  | { type: 'usage'; usage: Usage }
  | { type: 'end'; reason: EndReason }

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

/** Packages here have no DOM types. */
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

export interface Signal {
  readonly aborted: boolean
}

export type Fetch = (
  url: string,
  init: { method: string; headers: Record<string, string>; body?: string; signal?: Signal },
) => Promise<FetchResponse>

export interface Provider {
  id: ProviderId
  /** A free request (the model list); throws `AiError` if refused. */
  check(key: string): Promise<void>
  /** After `signal`, the last event is an end, `stopped`. */
  stream(key: string, request: Request, signal?: Signal): AsyncIterable<StreamEvent>
}
