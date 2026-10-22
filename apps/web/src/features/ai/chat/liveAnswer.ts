import type { AnswerEnd, AnswerEvent, ToolView } from '@keiko/commands'

export interface Segment {
  savedAs: string | null
  text: string
  reasoning: string
  tools: ToolView[]
  searches: string[]
  sources: { url: string; title: string }[]
}

export interface LiveView {
  segments: Segment[]
  running: boolean
  end: AnswerEnd | null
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

export function apply(view: LiveView, event: AnswerEvent) {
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

/** Segments change in place, so React needs a fresh copy. */
export const snapshot = (view: LiveView): LiveView => ({
  ...view,
  segments: view.segments.map((segment) => ({ ...segment, tools: [...segment.tools] })),
})
