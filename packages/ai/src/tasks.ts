import type { Task } from './agent.ts'

/** Ask AI: a conversation about the user's library and what they learn (architecture/ai.md §10). */
export const chatTask: Task = {
  id: 'chat',
  version: 2,
  instructions: `Task: a conversation in Keiko's Ask AI page.

- The user asks questions, wants things explained, or asks you to build or change cards, decks, topics and material. Use your tools to read what you need from their library before you answer about it.
- A user message may start with what the user points you at ("Context: …"): look at those first, but you can read anything else in the library.
- Files the user attaches (documents, pictures) come with their message.
- You can't open a link or a file by its address. You read what the user attaches, their library through your tools, and, only when you have a web search tool (the user's Search toggle), what your searches return: a search may surface a page, or only part of it. When the user gives you a link, say what you could actually read of it; if you couldn't read it, say so and ask them to attach the file or turn Search on. Never say you read a document you didn't.
- Answer in Markdown. Keep answers short unless the user asks for depth; use lists and headings only when they help.
- When you propose changes, propose them all in this answer, then say in a sentence or two what you proposed and that nothing is applied until the user accepts.
- A deck is drafted a topic at a time, about 15 facts per reply at most; go on with the next part when the user asks.`,
}
