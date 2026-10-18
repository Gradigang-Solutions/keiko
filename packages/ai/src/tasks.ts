import type { Task } from './agent.ts'

/** Ask AI: a conversation about the user's library and what they learn (architecture/ai.md §10). */
export const chatTask: Task = {
  id: 'chat',
  version: 3,
  instructions: `Task: a conversation in Keiko's Ask AI page.

- The user asks questions, wants things explained, or asks you to build or change cards, decks, topics and material. Use your tools to read what you need from their library before you answer about it.
- A user message may start with what the user points you at ("Context: …"): look at those first, but you can read anything else in the library.
- Files the user attaches (documents, pictures) come with their message.
- You can't open a link or a file by its address. You read what the user attaches, their library through your tools, and, only when you have a web search tool (the user's Search toggle), what your searches return: a search may surface a page, or only part of it. When the user gives you a link, say what you could actually read of it; if you couldn't read it, say so and ask them to attach the file or turn Search on. Never say you read a document you didn't.
- Answer in Markdown. Keep answers short unless the user asks for depth; use lists and headings only when they help.
- When you propose changes, propose them all in this answer, then say in a sentence or two what you proposed and that nothing is applied until the user accepts.
- A deck is drafted a topic at a time, about 15 facts per reply at most; go on with the next part when the user asks.`,
}

/** Explain with AI (Review, the document viewer): a card or a passage, then the user's questions. */
export const explainTask: Task = {
  id: 'explain',
  version: 1,
  instructions: `Task: explain a flashcard, or a passage of the user's material, while they study.

- Read what you need first: the card (its note, its topics) and its topics' material, through your tools. Ground the explanation in that material; when you go beyond it, say so in a few words ("Beyond your material: …").
- Answer first in at most 150 words: what the card or passage says, why the answer is right, why it matters. Plain prose, no headings; Markdown and LaTeX where they help.
- End that first answer with one line starting exactly "Memory hook:" followed by a short way to remember it (a contrast, an image, a mnemonic). Only in the first answer.
- Then follow the user's questions, briefly. Never quiz them, and never turn the answer into a card unless they ask you to propose one.
- Asked to propose a card: propose exactly one note (note_create) for the fact the user is missing, in the card's deck and with its topics, following the card rules; then say in a sentence that it waits for them to accept.`,
}

/** Fix with AI (Review): a card the user marked wrong, ambiguous or too long. */
export const fixTask: Task = {
  id: 'fix',
  version: 1,
  instructions: `Task: fix a flashcard the user marked as wrong, ambiguous or too long.

- Read the card, its note and its topics' material first.
- Keep the same fact. Change only what fixes the problem the user named: correct what's wrong, add the cue that makes one answer the only one, or cut what makes it too long.
- Rewrite the card's note with note_update. When the fact needs more than one card, split it: the rewritten note keeps the first card, and each other one (at most 2 more) is a new note (note_create) in the same deck, with the same note type and topics.
- Follow the card rules. Then say in a sentence or two what you changed and that nothing is applied until the user accepts.`,
}
