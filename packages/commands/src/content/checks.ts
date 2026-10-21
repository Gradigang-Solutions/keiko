import { plainLine, plainText, renderCard, type ReadTables, type RenderedCard } from '@keiko/core'
import { fieldToTextHtml } from '@keiko/markdown'
import { cardsOfNote, noteTypeOf } from './lookup.ts'

/** The longest answer a card may have, in words (architecture/ai.md §10, rule 1). */
const MAX_ANSWER_WORDS = 15
/** How alike two notes' text may be (trigram Jaccard) before one is a near-duplicate. */
const DUPLICATE_SIMILARITY = 0.85

const wordsOf = (text: string) => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []

/** Math spans: `$$…$$`, `$…$`, `\(…\)`, `\[…\]`. */
const MATH = /\$\$[\s\S]*?\$\$|\$[^$\n]*\$|\\\([\s\S]*?\\\)|\\\[[\s\S]*?\\\]/g
const withoutMath = (text: string) => text.replace(MATH, ' ')
/** An answer's length in words, a formula counting as one (its commands aren't words). */
const lengthOf = (text: string) =>
  wordsOf(withoutMath(text)).length + (text.match(MATH) ?? []).length

function trigrams(text: string): Set<string> {
  const normal = ` ${wordsOf(text).join(' ')} `
  const grams = new Set<string>()
  for (let i = 0; i + 3 <= normal.length; i++) grams.add(normal.slice(i, i + 3))
  return grams
}

function similarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0
  let shared = 0
  for (const gram of a) if (b.has(gram)) shared++
  return shared / (a.size + b.size - shared)
}

type Range = readonly [start: number, end: number]

/**
 * A card's answer as plain text: its cloze deletions, what its back shows below its answer line,
 * or, a back without one, what it adds to its front.
 */
function answerOf(card: RenderedCard, cloze: boolean): string {
  if (cloze) return card.clozes.map(plainLine).join(' ')
  if (card.aboveLine !== null) return plainLine(card.answer)
  const question = plainLine(card.question)
  const whole = plainLine(card.back)
  return whole.startsWith(question) ? whole.slice(question.length).trim() : whole
}

/**
 * Where `html`'s list items lie: lines written as a list (`-`, `*`, `+`, `1.`, in an HTML field)
 * and `<li>` elements (a Markdown list, rendered).
 */
function listItems(html: string): Range[] {
  const items: Range[] = []
  let lineStart = 0
  for (const end of [...html.matchAll(/\n|<br\s*\/?>/gi), null]) {
    const lineEnd = end ? end.index : html.length
    const line = html.slice(lineStart, lineEnd)
    const written = !/<li\b/i.test(line) && /^\s*([-*+]|\d+[.)])\s+\S/.test(plainText(line))
    if (written) items.push([lineStart, lineEnd])
    if (end) lineStart = end.index + end[0].length
  }
  for (const item of html.matchAll(/<li\b[^>]*>[\s\S]*?(?=<\/li>|<li\b|$)/gi))
    items.push([item.index, item.index + item[0].length])
  return items
}

/**
 * Whether a card's answer is formatted as a list: three list items or more holding it. Exact in
 * every language; a list written as a sentence ("A, B and C") is left to the instructions, as
 * commas can't tell it from one fact ("Monday, July 4, 1776"). A cloze's answer is its own
 * deletions: a list inside one deletion, or items each holding one (the renderer's
 * `<span class="cloze">`); a list elsewhere on its back (Back Extra) isn't its answer.
 */
function answerIsList(card: RenderedCard, cloze: boolean): boolean {
  if (!cloze) {
    const added =
      card.aboveLine !== null
        ? card.answer
        : card.back.startsWith(card.question)
          ? card.back.slice(card.question.length)
          : card.back
    return listItems(added).length >= 3
  }
  if (card.clozes.some((deletion) => listItems(deletion).length >= 3)) return true
  const held = listItems(card.back).filter(([start, end]) =>
    /<span class="cloze">/.test(card.back.slice(start, end)),
  )
  return held.length >= 3
}

/**
 * A problem a note has, and what to tell the caller. `subject`: what it's about, when the note
 * can have it more than once (the card it's on, the note it duplicates).
 */
export interface NoteProblem {
  code: 'noCard' | 'cloze' | 'length' | 'list' | 'givenAway' | 'duplicate'
  message: string
  subject?: string
}

/**
 * Every problem that keeps a note an AI or MCP proposes from being a good card (architecture/ai.md
 * §10), each once per card it's on: a cloze that doesn't parse, no card at all, an answer too
 * long, a list, an answer the question already gives, a near-duplicate of another note. All are
 * found, so an edit is judged on the problems it brings. Read from the proposal's dry run.
 */
export async function noteProblems(read: ReadTables, noteId: string): Promise<NoteProblem[]> {
  const found = new Map<string, NoteProblem>()
  const problem = (code: NoteProblem['code'], message: string, subject?: string) => {
    const key = `${code}\0${subject ?? ''}`
    if (!found.has(key)) found.set(key, { code, message, ...(subject ? { subject } : {}) })
  }
  const list = () => [...found.values()]
  const note = await read.get('notes', noteId)
  const noteType = note && !note.deleted ? await noteTypeOf(read, note.noteTypeId) : undefined
  if (!note || !noteType) return []
  const cloze = noteType.kind === 'cloze'
  const cards = await cardsOfNote(read, noteId)
  if (cards.length === 0)
    problem(
      'noCard',
      cloze
        ? 'This note makes no card: mark at least one deletion as {{c1::answer}}.'
        : 'This note makes no card: its question is empty.',
    )
  for (const card of cards) {
    const onCard = `card ${card.slot}`
    // Read as the lists and the AI read it: fields' Markdown rendered, its math as written.
    const rendered = renderCard({
      noteType,
      values: note.fields,
      slot: card.slot,
      tags: note.tags,
      deckPath: '',
      flag: null,
      renderField: fieldToTextHtml,
    })
    // A deletion left unclosed stays as written.
    if (/\{\{c\d+(?:,\d+)*::/i.test(rendered.question + rendered.back))
      problem(
        'cloze',
        cloze
          ? 'A cloze deletion isn’t closed: write {{c1::answer}}.'
          : 'Cloze deletions only work in a Cloze note; use the Cloze type, or write a question and an answer.',
        onCard,
      )
    const question = plainLine(rendered.question)
    const answer = answerOf(rendered, cloze)
    const length = lengthOf(answer)
    if (length > MAX_ANSWER_WORDS)
      problem(
        'length',
        `The answer has ${length} words; keep it to 1–8, never more than ${MAX_ANSWER_WORDS}: one fact per card.`,
        onCard,
      )
    if (answerIsList(rendered, cloze))
      problem(
        'list',
        'The answer is a list: make one card per item, each with a cue that tells it apart (an ordered sequence as overlapping cloze deletions).',
        onCard,
      )
    // Words that carry meaning (3 letters or more), and at least three of them: an answer "A"
    // isn't the article in the question, nor "Earth" one of the choices it offers.
    // Math aside: `\frac` in both isn't the answer given away.
    const asked = new Set(wordsOf(withoutMath(question)))
    const meant = wordsOf(withoutMath(answer)).filter((word) => word.length >= 3)
    if (!cloze && meant.length >= 3 && meant.every((word) => asked.has(word)))
      problem('givenAway', 'The question already contains the answer.', onCard)
  }
  const text = Object.values(note.fields).join(' ')
  const own = trigrams(text)
  for (const other of await read.all('notes')) {
    if (other.id === noteId || other.deleted) continue
    // Texts of very different lengths can’t be near-duplicates: most notes aren’t compared.
    const otherText = Object.values(other.fields).join(' ')
    if (Math.min(text.length, otherText.length) < Math.max(text.length, otherText.length) / 2)
      continue
    if (similarity(own, trigrams(otherText)) >= DUPLICATE_SIMILARITY) {
      problem(
        'duplicate',
        `This is nearly the same as an existing note (${other.id}); don't add a duplicate.`,
        other.id,
      )
      break
    }
  }
  return list()
}
