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

/** What a task tells the model after the preamble, versioned for the request log (`chat@1`). */
export interface Task {
  id: string
  version: number
  instructions: string
}

/**
 * What a tool answered: the text the model reads, whether the call failed, and whether it ends
 * the answer (quick replies: the user answers next).
 */
export interface ToolOutcome {
  content: string
  error?: boolean
  end?: boolean
  /** What the result is, for the interface (kept with it, never sent to the provider). */
  info?: ToolResultInfo
}

/** The tools an answer may use, and how to run a call. */
export interface AgentTools {
  definitions: Tool[]
  run(call: { id: string; name: string; input: unknown }, signal?: Signal): Promise<ToolOutcome>
}

/** How many requests one answer makes at most before it asks to continue (architecture/ai.md §4). */
export const STEP_LIMIT = 25

/** Why an answer ended: as a provider says, or at the step limit (Continue resumes it). */
export type AgentEndReason = 'done' | 'stepLimit' | 'maxTokens' | 'refused' | 'stopped'

/** What an answer streams: the provider's events, each tool's result, and each message to keep. */
export type AgentEvent =
  | Exclude<StreamEvent, { type: 'end' } | { type: 'usage' } | { type: 'message' }>
  /** A message to keep; the model's own carries the usage of the request that wrote it. */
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
  /** The conversation so far; the answer's messages are streamed (`message`) to add to it. */
  messages: Message[]
  tools: AgentTools
  reasoning?: Reasoning
  webSearch?: boolean
  /** What it's about, for the request log. */
  context: string
  /** The chat it answers in, for the request log. */
  chatId?: string
  signal?: Signal
  maxSteps?: number
}

const stoppedResult = 'Not run: the user stopped the answer.'

/** The instructions of a task's requests: the preamble (the same for every task, so cached), then the task's. */
export const instructionsOf = (task: Task) => `${PREAMBLE}\n\n${task.instructions}`

/**
 * One answer: sends the conversation, runs the tools the model calls (in order) and sends their
 * results back, until the model answers, it's stopped, or it reaches the step limit. Each message
 * it adds is streamed as a `message` event; a conversation ending in tool results continues where
 * it paused when sent again (Continue). A stop drops the calls not yet run.
 */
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
    // A tool that throws (a storage error, a bug) answers with the error: the call still gets
    // its result, so the conversation stays one the providers take.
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
