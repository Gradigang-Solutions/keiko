import type { AgentEndReason, ToolResultInfo } from '@keiko/ai'

/** Why an answer ended, as its chat shows it: as the agent says, or failed (`error` says why). */
export type AnswerEnd = AgentEndReason | 'failed'

/**
 * What an answer streams to the screens while it's written: `start` first (Stop shows at once,
 * before the model's first word), then the model's text, its reasoning,
 * each tool call and result, and its web searches; `saved` once the pieces before it are in the
 * chat as a message (the screen then shows the message instead); `end` last.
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

/** The answer being written in a chat (or the last one written there since the app started). */
export interface LiveAnswer {
  chatId: string
  /** How many events it streamed: the number of its last one. */
  seq: number
  events: AnswerEvent[]
  running: boolean
}

/** An answer under way: where its pieces go, and how it's stopped. */
export interface AnswerRun {
  signal: { readonly aborted: boolean }
  push(event: AnswerEvent): void
  stop(): void
  finish(reason: AnswerEnd): void
}

type Listener = (chatId: string, seq: number, event: AnswerEvent) => void

/** A real `AbortSignal` where the runtime has one (it stops a request still waiting on its first byte). */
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

/**
 * The answers written on this device, one at a time per chat: each streams its pieces, numbered,
 * to listeners (the screens), and keeps them so a screen opened midway catches up. Device state,
 * never stored: an answer lives as long as the app.
 */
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
    /** Starts an answer in `chatId`; null when one is being written there already. */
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

    /** Stops the answer being written in `chatId`; whether there was one. */
    stop(chatId: string): boolean {
      const stop = stops.get(chatId)
      stop?.()
      return stop !== undefined
    },

    running: (chatId: string) => live.get(chatId)?.running ?? false,

    /** The chat's answer as it stands, for a screen to start from. */
    get(chatId: string): LiveAnswer | null {
      const answer = live.get(chatId)
      return answer ? { ...answer, events: [...answer.events] } : null
    },

    /** Forgets a chat's answer (the chat was deleted). */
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
