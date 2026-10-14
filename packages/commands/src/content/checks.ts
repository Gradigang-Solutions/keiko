import { renderCard, stripHtml, type ReadTables } from '@keiko/core'
import { cardsOfNote, noteTypeOf } from './lookup.ts'

/** The longest answer a card may have, in words (architecture/ai.md §10, rule 1). */
const MAX_ANSWER_WORDS = 15
/** How alike two notes' text may be (trigram Jaccard) before one is a near-duplicate. */
const DUPLICATE_SIMILARITY = 0.85

const plain = (html: string) => stripHtml(html).replace(/\s+/g, ' ').trim()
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
 * A cloze card's deletions on its rendered back (only its own number's are wrapped in
 * `<span class="cloze">`): where each lies, tags included, and its content as written. Spans are
 * counted inside one, so a nested deletion doesn't end it early; the back must have no spans but
 * the renderer's (`noteProblems` renames the fields' own).
 */
function deletionsOf(back: string): { range: Range; content: string }[] {
  const deletions: { range: Range; content: string }[] = []
  let depth = 0
  let start = 0
  let contentStart = 0
  for (const tag of back.matchAll(/<(\/?)span\b[^>]*>/gi)) {
    const at = tag.index
    if (tag[1]) {
      if (depth === 0) continue
      depth--
      if (depth === 0) {
        deletions.push({
          range: [start, at + tag[0].length],
          content: back.slice(contentStart, at),
        })
      }
    } else if (depth > 0) {
      depth++
    } else if (/class="cloze"/.test(tag[0])) {
      depth = 1
      start = at
      contentStart = at + tag[0].length
    }
  }
  return deletions
}

/** A card's answer as plain text: its cloze deletions, or what its back adds to its front. */
function answerOf(front: string, back: string, cloze: boolean): string {
  if (cloze)
    return deletionsOf(back)
      .map((deletion) => plain(deletion.content))
      .join(' ')
  const question = plain(front)
  const whole = plain(back)
  return whole.startsWith(question) ? whole.slice(question.length).trim() : whole
}

/** Where `html`'s list items lie: Markdown list lines (`-`, `*`, `+`, `1.`) and `<li>` elements. */
function listItems(html: string): Range[] {
  const items: Range[] = []
  let lineStart = 0
  for (const end of [...html.matchAll(/\n|<br\s*\/?>/gi), null]) {
    const lineEnd = end ? end.index : html.length
    const line = html.slice(lineStart, lineEnd)
    if (/^\s*([-*+]|\d+[.)])\s+\S/.test(stripHtml(line))) items.push([lineStart, lineEnd])
    if (end) lineStart = end.index + end[0].length
  }
  for (const item of html.matchAll(/<li\b[^>]*>[\s\S]*?(?=<\/li>|<li\b|$)/gi))
    items.push([item.index, item.index + item[0].length])
  return items
}

const overlaps = ([a, b]: Range, [c, d]: Range) => a < d && c < b

/**
 * Whether a card's answer is formatted as a list: three list items or more holding it. Exact in
 * every language; a list written as a sentence ("A, B and C") is left to the instructions, as
 * commas can't tell it from one fact ("Monday, July 4, 1776"). A cloze's answer is its own
 * deletions: items holding them, whether the list is inside one deletion or each item is one; a
 * list elsewhere on its back (Back Extra) isn't its answer.
 */
function answerIsList(front: string, back: string, cloze: boolean): boolean {
  if (!cloze) {
    const added = back.startsWith(front) ? back.slice(front.length) : back
    return listItems(added).length >= 3
  }
  const deletions = deletionsOf(back).map((deletion) => deletion.range)
  const held = listItems(back).filter((item) => deletions.some((range) => overlaps(item, range)))
  return held.length >= 3
}

/** One kind of problem a note has, and what to tell the caller. */
export interface NoteProblem {
  code: 'noCard' | 'cloze' | 'length' | 'list' | 'givenAway' | 'duplicate'
  message: string
}

/**
 * Every kind of problem that keeps a note an AI or MCP proposes from being a good card
 * (architecture/ai.md §10), each once: a cloze that doesn't parse, no card at all, an answer too
 * long, a list, an answer the question already gives, a near-duplicate of another note. All are
 * found, so an edit is judged on the kinds it brings. Read from the proposal's dry run.
 */
export async function noteProblems(read: ReadTables, noteId: string): Promise<NoteProblem[]> {
  const found = new Map<NoteProblem['code'], string>()
  const problem = (code: NoteProblem['code'], message: string) => {
    if (!found.has(code)) found.set(code, message)
  }
  const list = () => [...found].map(([code, message]) => ({ code, message }))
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
  // Spans written in the fields are renamed, so the only spans on a back are the renderer's own
  // deletions, balanced and nested: one left open in a field (`{{c1::\`<span>\`}}`) can't hide
  // where a deletion ends.
  const checkedValues = Object.fromEntries(
    Object.entries(note.fields).map(([id, value]) => [
      id,
      value.replace(/<(\/?)span\b/gi, '<$1x-span'),
    ]),
  )
  for (const card of cards) {
    const { front, back } = renderCard({
      noteType,
      values: checkedValues,
      slot: card.slot,
      tags: note.tags,
      deckPath: '',
      flag: null,
    })
    if (/\{\{c\d+::/i.test(front + back))
      problem(
        'cloze',
        cloze
          ? 'A cloze deletion isn’t closed: write {{c1::answer}}.'
          : 'Cloze deletions only work in a Cloze note; use the Cloze type, or write a question and an answer.',
      )
    const question = plain(front)
    const answer = answerOf(front, back, cloze)
    const length = lengthOf(answer)
    if (length > MAX_ANSWER_WORDS)
      problem(
        'length',
        `The answer has ${length} words; keep it to 1–8, never more than ${MAX_ANSWER_WORDS}: one fact per card.`,
      )
    if (answerIsList(front, back, cloze))
      problem(
        'list',
        'The answer is a list: make one card per item, each with a cue that tells it apart (an ordered sequence as overlapping cloze deletions).',
      )
    // Words that carry meaning (3 letters or more), and at least three of them: an answer "A"
    // isn't the article in the question, nor "Earth" one of the choices it offers.
    // Math aside: `\frac` in both isn't the answer given away.
    const asked = new Set(wordsOf(withoutMath(question)))
    const meant = wordsOf(withoutMath(answer)).filter((word) => word.length >= 3)
    if (!cloze && meant.length >= 3 && meant.every((word) => asked.has(word)))
      problem('givenAway', 'The question already contains the answer.')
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
      )
      break
    }
  }
  return list()
}
