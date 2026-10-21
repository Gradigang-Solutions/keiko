import type { AgentEndReason, ToolResultInfo } from '@keiko/ai'

export type AnswerEnd = AgentEndReason | 'failed'

/**
 * `start` comes first, so Stop shows before the model's first word; `saved` once the pieces before
 * it are in the chat as a message.
 */
export type AnswerEvent =
  | { type: 'start' }
  | { type: 'text'; text: string }
  | { type: 'reasoning'; text: string }
  | { type: 'toolCall'; id: string; name: string; input: unknown }
  | {
      type: 'toolResult'
      id: string
      name: string
      content: string
      error: boolean
      info?: ToolResultInfo
    }
  | { type: 'search'; query: string }
  | { type: 'source'; url: string; title: string }
  | { type: 'saved'; messageId: string }
  | { type: 'end'; reason: AnswerEnd }

export interface LiveAnswer {
  chatId: string
  seq: number
  events: AnswerEvent[]
  running: boolean
}

export interface AnswerRun {
  signal: { readonly aborted: boolean }
  push(event: AnswerEvent): void
  stop(): void
  finish(reason: AnswerEnd): void
}

type Listener = (chatId: string, seq: number, event: AnswerEvent) => void

/** Where the runtime has one, it also stops a request still waiting on its first byte. */
function abortable(): { signal: { readonly aborted: boolean }; abort(): void } {
  const Controller = (
    globalThis as {
      AbortController?: new () => { signal: { aborted: boolean }; abort(): void }
    }
  ).AbortController
  if (Controller) {
    const controller = new Controller()
    return { signal: controller.signal, abort: () => controller.abort() }
  }
  const signal = { aborted: false }
  return {
    signal,
    abort: () => {
      signal.aborted = true
    },
  }
}

/** Pieces are kept so a screen opened midway catches up. Device state, never stored. */
export function createAnswers() {
  const live = new Map<string, LiveAnswer>()
  const stops = new Map<string, () => void>()
  const listeners = new Set<Listener>()

  const emit = (answer: LiveAnswer, event: AnswerEvent) => {
    answer.events.push(event)
    answer.seq++
    for (const listener of listeners) listener(answer.chatId, answer.seq, event)
  }

  return {
    start(chatId: string): AnswerRun | null {
      if (live.get(chatId)?.running) return null
      const answer: LiveAnswer = { chatId, seq: 0, events: [], running: true }
      live.set(chatId, answer)
      const { signal, abort } = abortable()
      stops.set(chatId, abort)
      emit(answer, { type: 'start' })
      return {
        signal,
        push: (event) => {
          if (answer.running) emit(answer, event)
        },
        stop: abort,
        finish(reason) {
          if (!answer.running) return
          emit(answer, { type: 'end', reason })
          answer.running = false
          stops.delete(chatId)
        },
      }
    },

    stop(chatId: string): boolean {
      const stop = stops.get(chatId)
      stop?.()
      return stop !== undefined
    },

    running: (chatId: string) => live.get(chatId)?.running ?? false,

    get(chatId: string): LiveAnswer | null {
      const answer = live.get(chatId)
      return answer ? { ...answer, events: [...answer.events] } : null
    },

    forget(chatId: string) {
      stops.get(chatId)?.()
      live.delete(chatId)
      stops.delete(chatId)
    },

    subscribe(listener: Listener): () => void {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}

export type Answers = ReturnType<typeof createAnswers>
