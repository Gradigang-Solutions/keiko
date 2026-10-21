import { PREAMBLE } from './preamble.ts'
import type { Ai } from './service.ts'
import type {
  Feature,
  Message,
  Part,
  Reasoning,
  Signal,
  StreamEvent,
  Tool,
  ToolResultInfo,
  Usage,
} from './types.ts'

/** Versioned for the request log (`chat@1`). */
export interface Task {
  id: string
  version: number
  instructions: string
}

/** `end`: the answer stops for the user (quick replies). */
export interface ToolOutcome {
  content: string
  error?: boolean
  end?: boolean
  /** Never sent to the provider. */
  info?: ToolResultInfo
}

export interface AgentTools {
  definitions: Tool[]
  run(call: { id: string; name: string; input: unknown }, signal?: Signal): Promise<ToolOutcome>
}

export const STEP_LIMIT = 25

/** `stepLimit`: Continue resumes it. */
export type AgentEndReason = 'done' | 'stepLimit' | 'maxTokens' | 'refused' | 'stopped'

export type AgentEvent =
  | Exclude<StreamEvent, { type: 'end' } | { type: 'usage' } | { type: 'message' }>
  /** The model's own carries the usage of the request that wrote it. */
  | { type: 'message'; message: Message; usage?: Usage }
  | {
      type: 'toolResult'
      id: string
      name: string
      content: string
      error: boolean
      info?: ToolResultInfo
    }
  | { type: 'end'; reason: AgentEndReason }

export interface AgentRequest {
  feature: Feature
  model: string
  task: Task
  messages: Message[]
  tools: AgentTools
  reasoning?: Reasoning
  webSearch?: boolean
  context: string
  chatId?: string
  signal?: Signal
  maxSteps?: number
}

const stoppedResult = 'Not run: the user stopped the answer.'

/** The preamble first: the same for every task, so cached. */
export const instructionsOf = (task: Task) => `${PREAMBLE}\n\n${task.instructions}`

/** A stop drops the calls not yet run; a conversation ending in tool results goes on when sent again. */
export async function* runAgent(ai: Ai, request: AgentRequest): AsyncIterable<AgentEvent> {
  const messages = [...request.messages]
  const { signal } = request
  const maxSteps = request.maxSteps ?? STEP_LIMIT
  const add = (message: Message, usage?: Usage): AgentEvent => {
    messages.push(message)
    return { type: 'message', message, ...(usage ? { usage } : {}) }
  }
  for (let step = 0; step < maxSteps; step++) {
    let answer: Message | null = null
    let usage: Usage | undefined
    let reason: AgentEndReason = 'done'
    let paused = false
    const written: string[] = []
    const calls: Extract<Part, { type: 'toolCall' }>[] = []
    for await (const event of ai.stream(
      request.feature,
      {
        model: request.model,
        instructions: instructionsOf(request.task),
        messages,
        tools: request.tools.definitions,
        ...(request.reasoning ? { reasoning: request.reasoning } : {}),
        ...(request.webSearch ? { webSearch: true } : {}),
      },
      {
        context: request.context,
        ...(request.chatId ? { chatId: request.chatId } : {}),
        task: `${request.task.id}@${request.task.version}`,
        ...(signal ? { signal } : {}),
      },
    )) {
      if (event.type === 'usage') {
        usage = event.usage
        continue
      }
      if (event.type === 'end') {
        if (event.reason === 'paused') paused = true
        else reason = event.reason === 'toolCalls' ? 'done' : event.reason
        continue
      }
      if (event.type === 'message') {
        answer = event.message
        continue
      }
      if (event.type === 'text') written.push(event.text)
      if (event.type === 'toolCall') calls.push({ ...event })
      yield event
    }
    if (reason === 'stopped' || !answer) {
      // What was written stays (without its calls), so the conversation can go on after it.
      if (written.length > 0)
        yield add({ role: 'assistant', parts: [{ type: 'text', text: written.join('') }] })
      yield { type: 'end', reason: 'stopped' }
      return
    }
    yield add(answer, usage)
    // A paused turn (the provider's own long search) goes on when the conversation is sent again.
    if (paused && calls.length === 0) continue
    if (calls.length === 0) {
      yield { type: 'end', reason }
      return
    }
    const results: Part[] = []
    let ended = false
    // A throwing tool answers with its error: providers refuse a call left without a result.
    const run = async (call: (typeof calls)[number]): Promise<ToolOutcome> => {
      try {
        return await request.tools.run(call, signal)
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        return { content: `The tool failed: ${message}`, error: true }
      }
    }
    for (const call of calls) {
      const skipped = signal?.aborted === true
      const outcome: ToolOutcome = skipped
        ? { content: stoppedResult, error: true }
        : await run(call)
      if (outcome.end && !outcome.error) ended = true
      results.push({
        type: 'toolResult',
        id: call.id,
        content: outcome.content,
        ...(outcome.error ? { error: true } : {}),
        ...(outcome.info ? { info: outcome.info } : {}),
      })
      if (!skipped)
        yield {
          type: 'toolResult',
          id: call.id,
          name: call.name,
          content: outcome.content,
          error: outcome.error ?? false,
          ...(outcome.info ? { info: outcome.info } : {}),
        }
    }
    // Every call gets its result, run or not: providers refuse a call left unanswered.
    yield add({ role: 'user', parts: results })
    if (signal?.aborted) {
      yield { type: 'end', reason: 'stopped' }
      return
    }
    // The answer waits for the user (quick replies): their next message carries on from here.
    if (ended) {
      yield { type: 'end', reason: 'done' }
      return
    }
  }
  yield { type: 'end', reason: 'stepLimit' }
}
