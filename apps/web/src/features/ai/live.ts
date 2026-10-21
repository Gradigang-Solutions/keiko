import type { ToolResultInfo } from '@keiko/ai'
import type { AnswerEnd, AnswerEvent, LiveAnswer } from '@keiko/commands'
import { useEffect, useState } from 'react'
import { useDevice } from '@/lib/deviceContext'

/** A tool call as the chat shows it: what was called, and what it answered once it has. */
export interface ToolView {
  id: string
  name: string
  input: unknown
  result?: { content: string; error: boolean; info?: ToolResultInfo }
}

/**
 * A stretch of an answer as it's written: what the model wrote, thought and called, until it's
 * kept as a message (`savedAs`), when the chat shows that message instead.
 */
export interface Segment {
  savedAs: string | null
  text: string
  reasoning: string
  tools: ToolView[]
  searches: string[]
  sources: { url: string; title: string }[]
}

/** The answer being written in a chat, as the screen draws it. */
export interface LiveView {
  segments: Segment[]
  running: boolean
  end: AnswerEnd | null
  /** When its last piece came (ms): a pause in its text shows it's still at work. */
  lastAt: number
}

const blank = (): Segment => ({
  savedAs: null,
  text: '',
  reasoning: '',
  tools: [],
  searches: [],
  sources: [],
})

/** Adds one event to the view, in place. */
function apply(view: LiveView, event: AnswerEvent) {
  if (event.type === 'start') {
    view.running = true
    return
  }
  if (event.type === 'end') {
    view.running = false
    view.end = event.reason
    return
  }
  let segment = view.segments.at(-1)
  if (!segment || segment.savedAs !== null) view.segments.push((segment = blank()))
  switch (event.type) {
    case 'text':
      segment.text += event.text
      break
    case 'reasoning':
      segment.reasoning += event.text
      break
    case 'toolCall':
      segment.tools.push({ id: event.id, name: event.name, input: event.input })
      break
    case 'toolResult': {
      // Results come after the round's message is kept: they belong to the calls before it.
      for (const part of view.segments) {
        const call = part.tools.find((tool) => tool.id === event.id)
        if (call)
          call.result = {
            content: event.content,
            error: event.error,
            ...(event.info ? { info: event.info } : {}),
          }
      }
      break
    }
    case 'search':
      segment.searches.push(event.query)
      break
    case 'source':
      segment.sources.push({ url: event.url, title: event.title })
      break
    case 'saved':
      segment.savedAs = event.messageId
      break
  }
}

/** A copy React sees as new, segments included (they change in place as events come). */
const snapshot = (view: LiveView): LiveView => ({
  ...view,
  segments: view.segments.map((segment) => ({ ...segment, tools: [...segment.tools] })),
})

/**
 * The answer being written in a chat, followed piece by piece: the device's answer as it stands
 * first, then each piece as the worker sends it (numbered, so none is missed or counted twice),
 * drawn once per frame.
 */
export function useLiveAnswer(chatId: string): LiveView | null {
  const device = useDevice()
  const [view, setView] = useState<LiveView | null>(null)
  useEffect(() => {
    let alive = true
    let seq: number | null = null
    let current: LiveView = { segments: [], running: false, end: null, lastAt: 0 }
    const early: { seq: number; event: AnswerEvent }[] = []
    let frame: number | null = null
    const draw = () => {
      frame = null
      if (alive) setView(snapshot(current))
    }
    const take = (at: number, event: AnswerEvent) => {
      // A new answer starts at 1 (the one under way already counted its own).
      if (at === 1 && !(current.running && seq !== null && seq >= 1))
        current = { segments: [], running: true, end: null, lastAt: Date.now() }
      else if (seq !== null && at <= seq) return
      seq = at
      apply(current, event)
      current.lastAt = Date.now()
      frame ??= requestAnimationFrame(draw)
    }
    const stop = device.onAnswer((id, at, event) => {
      if (id !== chatId) return
      if (seq === null) early.push({ seq: at, event })
      else take(at, event)
    })
    device
      .query('ai.chat.answer.get', { chatId })
      .then(({ value }) => {
        if (!alive) return
        const answer = value as LiveAnswer | null
        current = { segments: [], running: answer?.running ?? false, end: null, lastAt: Date.now() }
        for (const event of answer?.events ?? []) apply(current, event)
        seq = answer?.seq ?? 0
        for (const piece of early.splice(0)) take(piece.seq, piece.event)
        draw()
      })
      .catch(console.error)
    return () => {
      alive = false
      stop()
      if (frame !== null) cancelAnimationFrame(frame)
    }
  }, [device, chatId])
  return view
}
