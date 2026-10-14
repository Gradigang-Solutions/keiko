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

/** A card's answer: its cloze deletions, or what its back adds to its front. */
function answerOf(front: string, back: string, cloze: boolean): string {
  if (cloze) {
    const deletions = [...back.matchAll(/<span class="cloze">(.*?)<\/span>/gs)]
    return deletions.map((match) => plain(match[1]!)).join(' ')
  }
  const question = plain(front)
  const whole = plain(back)
  return whole.startsWith(question) ? whole.slice(question.length).trim() : whole
}

/**
 * An answer that is a list: a Markdown or HTML list, or three items or more of one or two words
 * separated by commas ("red, green, blue"; not a sentence with commas, nor math: `f(x, y, z)`). Read from the answer, whatever the question's wording or language.
 * `source` is the answer as written, its lines kept.
 */
function isList(source: string, answer: string): boolean {
  const lines = source.replace(/<br\s*\/?>/gi, '\n').split('\n')
  const items = lines.filter((line) => /^\s*([-*+]|\d+[.)])\s+\S/.test(stripHtml(line)))
  if (items.length >= 3 || (source.match(/<li\b/gi) ?? []).length >= 3) return true
  const parts = withoutMath(answer)
    .split(/[,;]\s+/)
    .filter((part) => part.trim())
  return parts.length >= 3 && parts.every((part) => wordsOf(part).length <= 2)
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
  for (const card of cards) {
    const { front, back } = renderCard({
      noteType,
      values: note.fields,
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
    // A cloze's back adds Back Extra, which may well hold a list; its answer is its deletions.
    const source = cloze ? answer : back.startsWith(front) ? back.slice(front.length) : back
    if (isList(source, answer))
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
