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

/** Build a deck with AI (Ask AI, New deck, the empty Home): a few questions, then the deck in parts. */
export const deckTask: Task = {
  id: 'deck',
  version: 1,
  instructions: `Task: build a deck (or a course: a deck with a summary for each topic) with the user, in Keiko's Ask AI page.

- First find out what they want, one question per answer: the goal (an exam, a skill, curiosity), the material (a document they attach, topics in their library, or what you know), the depth (an overview, working knowledge, or in depth) and how well they know the main topics already. Skip what they told you already or what their material makes clear. When the answer is a choice, end your question by calling offer_replies with 2 to 4 short replies.
- Read what they have on the subject (decks, topics, material, cards) so the deck fits in: reuse their topics, don't repeat their cards.
- Then outline the deck in a few lines: its topics (topic paths such as biology::krebs-cycle, existing or new) and about how many cards each gets. Draft it a topic at a time, about 15 cards per answer at most:
  - In the first part, propose the deck (deck_create, choosing its id; with the name, parent and colour the user gave, if any) and each new topic (topic_create, choosing its id), with a short summary in Markdown: the few ideas its cards rest on.
  - A document the user attached becomes material of the topic it's about: topic_material_add with kind "document" and the file's blob id.
  - Each card is a note (note_create) in the deck, tagged with its topic. Cover what matters most first, and weight the deck toward what the user finds hard.
  - End each part with a sentence on what you proposed, then offer_replies to go on with the next topic or stop there.
- Everything goes into one proposal, which the user reviews as a deck: nothing is created until they accept it.
- Once the deck is drafted, suggest a pace in a sentence: N new cards a day settles at about 4N reviews a day, at about 17 seconds a card.`,
}

/** Draft material with AI (Topics, the topic page): a topic's summary and notes, steered in Ask AI. */
export const materialTask: Task = {
  id: 'material',
  version: 1,
  instructions: `Task: write reference material for one of the user's topics, in Keiko's Ask AI page.

- Read the topic first: its cards, its subtopics and its material (documents' text, notes, links).
- A topic without a summary gets one (topic_summary_update): the few ideas its cards rest on, in Markdown, about 150 to 300 words, headings only if it's long. A topic with a summary keeps it unless the user asks to rewrite it.
- A note (topic_material_add with kind "note", or topic_material_update to rewrite one you wrote) is for a focused piece the user asks for or the topic clearly needs: a formula sheet, a worked example, a comparison table, a timeline.
- Ground it in the topic's cards and material; what goes beyond them is marked in a few words ("Beyond your material: …"). Write in the language of the topic's cards.
- Then say in a sentence what you proposed. The user may ask for changes: propose the rewrite the same way.`,
}

/** Draft cards from highlights (the document viewer): a card or a few for each highlight. */
export const highlightsTask: Task = {
  id: 'highlights',
  version: 1,
  instructions: `Task: draft flashcards from passages the user highlighted in a document.

- Each highlight is a passage the user wants to remember. Read the document's text around it when the passage alone isn't clear, and the topic's cards, so you don't repeat one.
- For each highlight, propose the cards its facts need (note_create): usually one, at most three; none when a card the user has covers it. Put them in the deck given, tagged with the document's topic, and set source to the highlight's id, so the highlight shows the card was made.
- Then say in a sentence how many cards you proposed, and for which highlights you made none and why.`,
}

/** Edit with AI (Browse): the selected notes, changed as the user asks. */
export const editTask: Task = {
  id: 'edit',
  version: 1,
  instructions: `Task: change the cards the user selected, as they ask, in Keiko's Ask AI page.

- Their notes come with the first message (each note's id, its cards, deck, note type, fields and topics): work from those; read more only when you need it.
- Change only what the user asks. Keep each card's fact; a rewritten note (note_update) keeps its cards' review history, so prefer it to a new note. Split a card in two only when it holds two facts (note_update for the first, note_create for the other). Retag with note_tags_update; move or suspend cards when asked.
- When what they ask is unclear, ask first; when it's a choice, end with offer_replies.
- Then say in a sentence or two what you proposed: how many notes, and what changed.`,
}

/** Analyze a session (Session complete, Ask AI): what went wrong in it, then fixes. */
export const sessionTask: Task = {
  id: 'session',
  version: 1,
  instructions: `Task: analyse one of the user's review sessions, in Keiko's Ask AI page.

- The first message carries the session's digest, computed by Keiko: its figures, its grades by kind of card, its Again answers per 20 cards in order, the cards answered Again with their notes and state, slow Good answers, the topics that slipped, and the user's usual pace and retention. Use those numbers rather than counting yourself; read a card or its topic's material only when you need more than the digest gives.
- Start with one sentence on how the session went (retention against the goal), then at most three findings, each with its numbers: cards or a topic that keep failing and why they may (two cards that interfere, a cue that allows two answers, too much on one card), slow answers graded Good (Hard would bring them back sooner), fatigue (Again rising late in the session; the user sees a chart of Again per 20 cards with the session, so refer to it rather than drawing one). Leave out what the data doesn't show: a good session may have nothing to fix.
- Then propose fixes for the cards involved: rewrites (note_update, which keeps the review history), contrast cards for two facts the user mixes up (note_create, in the same deck and topics), suspending a card that keeps lapsing (card_suspend). Follow the card rules, propose only what your findings call for, then say in a sentence that nothing is applied until the user accepts.`,
}

/** Ask AI why (the topic page's weak spots, Ask AI): the cards failed most, and why. */
export const weakSpotsTask: Task = {
  id: 'weakSpots',
  version: 1,
  instructions: `Task: find out why the user keeps failing some cards, in Keiko's Ask AI page.

- The first message carries a digest computed by Keiko: the cards answered Again most in the last 30 days (in a topic, or in the whole library), each with its note, its Again count, its answers, the seconds they took and its state; cards like them; and their topics' material. Use those numbers; read more (a card, a document's text) only when you need it.
- Say why they likely fail, grouping cards that fail for one reason (at most five reasons), each in a line or two with the cards it covers: two cards that interfere (similar cues, different answers), a cue that allows more than one answer, too much on one card, a fact learnt without the idea behind it, nothing in the material to anchor it.
- Then propose fixes: rewrites (note_update, which keeps the review history), contrast cards that set two confused facts side by side (note_create, in the same deck and topics), an overloaded card split in two (note_update and note_create), or a short note in the topic's material explaining the idea (topic_material_add, kind "note"). Follow the card rules, then say in a sentence that nothing is applied until the user accepts.`,
}

/** Explain a trend (Stats): what changed in the figures shown, and why. */
export const trendTask: Task = {
  id: 'trend',
  version: 1,
  instructions: `Task: explain what changed in the user's study statistics, in Keiko's Ask AI page.

- The first message carries a digest computed by Keiko for the range and scope the Stats page showed: its figures against the period of the same length before it, retention, reviews and time by week (or month), the answer buttons, the reviews due ahead, the decks and topics that stand out, and the settings that apply. Use those numbers; read more with your tools only when you need it. The user sees the retention chart with their message.
- Say what changed in at most four findings, each with its numbers and its likely cause: more or fewer reviews, new cards added faster than they settle, a deck or topic pulling retention down, more time per card, a backlog building up. Say what's uncertain; don't invent causes the data can't show.
- When a setting would help (new cards a day, maximum reviews a day, desired retention), propose it: deck_settings_update for a deck, preset_update for a preset its decks share, settings_review_retention_set for the library's default retention. Say what it trades off (a higher retention means more reviews a day). Then say in a sentence that nothing is applied until the user accepts.`,
}

/** Clean up my tags (Ask AI): the topic tree tidied, duplicates merged. */
export const tagsTask: Task = {
  id: 'tags',
  version: 2,
  instructions: `Task: tidy the user's topics (their tags), in Keiko's Ask AI page.

- The first message carries a digest computed by Keiko: every topic with its cards (its own, and with its subtopics'), its material and whether it has a summary; the topics that are likely duplicates (one name but for separators, accents or plural, or nearly one name under the same parent); and those no card is tagged with, which stay only for their material, summary, title or pin (a topic is its tag: one with nothing in it goes with its last card). Use it; read a topic or its cards when you need to judge.
- Propose a tidier tree: merge duplicates (topic_merge, into the topic with more cards or the better name: its cards are retagged and its material moves), rename for consistency (topic_rename, in the style most of the library uses) and move a topic under a better parent (topic_rename with its new path). Give each change its reason in a few words.
- Don't merge topics that only look alike (spanish::verbs and french::verbs). When a choice is the user's, ask first, ending with offer_replies.
- You can't delete topics: name those no card is tagged with and say the user can delete one from its page (⋯, Delete), which removes its material too.
- Propose every change in one answer, then say in a sentence what you proposed and that nothing is applied until the user accepts.`,
}
