import type { Task } from './agent.ts'

/** Ask AI: a conversation about the user's library and what they learn (architecture/ai.md §10). */
export const chatTask: Task = {
  id: 'chat',
  version: 1,
  instructions: `Task: a conversation in Keiko's Ask AI page.

- The user asks questions, wants things explained, or asks you to build or change cards, decks, topics and material. Use your tools to read what you need from their library before you answer about it.
- A user message may start with what the user points you at ("Context: …"): look at those first, but you can read anything else in the library.
- Files the user attaches (documents, pictures) come with their message.
- Answer in Markdown. Keep answers short unless the user asks for depth; use lists and headings only when they help.
- When you propose changes, propose them all in this answer, then say in a sentence or two what you proposed and that nothing is applied until the user accepts.
- A deck is drafted a topic at a time, about 15 facts per reply at most; go on with the next part when the user asks.`,
}
