import {
  cardSlots,
  renderCard,
  templateOf,
  type CardRow,
  type FieldFormat,
  type NoteRow,
  type NoteType,
  type NoteTypeRow,
  type NoteTypeTemplate,
  type ReadTables,
} from '@keiko/core'
import { fieldToHtml, removedFrom, renderHtml } from '@keiko/markdown'
import { noteTypeOf } from './lookup.ts'

const LISTED = 5
const MAX_CARDS = 5000

/** @public Named in the declarations emitted for what returns it. */
export interface CardProblem {
  problem: string
  noteType?: string
  template?: string
  cards?: number
  noteIds?: string[]
}

export interface ChangedRow {
  table: string
  id: string
  before: unknown
  after: unknown
}

export interface FoundProblems {
  problems?: CardProblem[]
  /** Only when more cards changed than were read. */
  cardsChecked?: number
}

const DRAWS = /<(?:img|video|audio|button|hr|path|line|rect|circle|ellipse|polyline|polygon)\b/i

const hasText = (html: string) =>
  html.replace(/<[^<>]*>/g, '').replace(/&nbsp;|&#xa0;|\s/gi, '') !== ''

const drawnBy = (html: string) => renderHtml(html, { media: (name) => name })

const showsNothing = (html: string) => {
  const drawn = drawnBy(html)
  return !DRAWS.test(drawn) && !hasText(drawn)
}

const NOTHING_ON_FRONT = 'The front shows nothing'
const NOTHING_ON_BACK = 'The back adds nothing to the front'

function faceProblem(noteType: NoteType, note: NoteRow, slot: string, renderField: RenderField) {
  const { question, back, aboveLine, answer } = renderCard({
    noteType,
    values: note.fields,
    slot,
    tags: note.tags,
    deckPath: '',
    flag: null,
    renderField,
  })
  if (showsNothing(question)) return NOTHING_ON_FRONT
  if (aboveLine !== null && !showsNothing(answer)) return null
  const shown = aboveLine ?? back
  return shown === question || drawnBy(shown).trim() === drawnBy(question).trim()
    ? NOTHING_ON_BACK
    : null
}

type RenderField = (value: string, format: FieldFormat) => string

function rememberedFields(): RenderField {
  const rendered = new Map<string, string>()
  return (value, format) => {
    const key = `${format}:${value}`
    const known = rendered.get(key)
    if (known !== undefined) return known
    const html = fieldToHtml(value, format)
    rendered.set(key, html)
    return html
  }
}

const listed = (names: readonly string[]) => names.join(', ')

function lost(html: string, ids: boolean): string[] {
  if (!html.includes('<')) return []
  const removed = removedFrom(html)
  const names = [...removed.tags.map((tag) => `<${tag}>`), ...removed.attributes]
  return [
    ...(names.length > 0 ? [`Keiko removes ${listed(names)}`] : []),
    ...(ids && removed.ids.length > 0
      ? [`Keiko renames ids (${listed(removed.ids)}), so CSS can't reach them: use a class`]
      : []),
  ]
}

const FONT_FACE = /@font-face\s*\{[^{}]*\}/gi
const URL_NAME = /\burl\(\s*["']?([^"'()]+)/gi

function filesByUrl(css: string): string[] {
  const names = [...css.replace(FONT_FACE, '').matchAll(URL_NAME)].map((match) => match[1]!.trim())
  const files = [...new Set(names)].filter((name) => !/^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(name))
  return files.length > 0
    ? [`url() can't show a file of the library (${listed(files)}): use <img src="name">`]
    : []
}

const TAG = /<[a-z][^<>]*>/gi
const PLAIN_FIELD = /\{\{\s*([^{}#^/:\s][^{}:]*)\}\}/g

function markdownInAttributes(noteType: NoteType, html: string): string[] {
  const markdown = new Set(
    noteType.fields.filter(({ format }) => format === 'markdown').map(({ name }) => name),
  )
  const names = [...html.matchAll(TAG)]
    .flatMap(([tag]) => [...tag.matchAll(PLAIN_FIELD)].map((match) => match[1]!.trim()))
    .filter((name) => markdown.has(name))
  return [...new Set(names)].map(
    (name) =>
      `{{${name}}} is inside an attribute but is a Markdown field, which breaks it: give the field the format html`,
  )
}

function sampleOf(noteType: NoteType, template: NoteTypeTemplate): string {
  const cloze = noteType.kind === 'cloze'
  const { question, back } = renderCard({
    noteType,
    values: Object.fromEntries(
      noteType.fields.map((field) => [field.id, cloze ? '{{c1::x}}' : 'x']),
    ),
    slot: cloze ? 'c1' : template.id,
    tags: [],
    deckPath: '',
    flag: null,
  })
  return `${question}\n${back}`
}

function typeProblems(noteType: NoteType): CardProblem[] {
  const own = noteType.templates.flatMap((template) => {
    const written = `${template.front}\n${template.back}`
    return [
      ...markdownInAttributes(noteType, written),
      ...lost(sampleOf(noteType, template), true),
      ...filesByUrl(written),
    ].map((problem) => ({ problem, noteType: noteType.name, template: template.name }))
  })
  return [
    ...own,
    ...filesByUrl(noteType.css).map((problem) => ({ problem, noteType: noteType.name })),
  ]
}

const sameTemplates = (a: NoteTypeRow | null, b: NoteTypeRow) =>
  a !== null && JSON.stringify(a.templates) === JSON.stringify(b.templates)

const live = <T extends { deleted?: boolean }>(row: unknown): T | null =>
  row && !(row as T).deleted ? (row as T) : null

/** What is wrong with the cards `changes` makes or alters, read on the rows they leave. */
export async function cardProblems(
  read: ReadTables,
  changes: readonly ChangedRow[],
): Promise<FoundProblems> {
  const problems: CardProblem[] = []
  const noteIds = new Set<string>()
  const changedFields = new Map<string, NoteRow | null>()
  const types = new Map<string, Promise<NoteType | undefined>>()
  const typeOf = (id: string) => {
    if (!types.has(id)) types.set(id, noteTypeOf(read, id))
    return types.get(id)!
  }
  for (const { table, id, before, after } of changes) {
    if (table === 'notes' && live(after)) {
      noteIds.add(id)
      changedFields.set(id, live<NoteRow>(before))
    }
  }
  for (const { table, id, before, after } of changes) {
    const row = table === 'noteTypes' ? live<NoteTypeRow>(after) : null
    const noteType = row ? await typeOf(id) : undefined
    if (!row || !noteType) continue
    problems.push(...typeProblems(noteType))
    if (sameTemplates(live<NoteTypeRow>(before), row)) continue
    for (const note of await read.where('notes', 'noteTypeId', id))
      if (!note.deleted) noteIds.add(note.id)
  }

  const renderField = rememberedFields()
  const found = new Map<string, CardProblem & { cards: number; noteIds: string[] }>()
  const tell = (problem: string, noteType: NoteType, noteId: string, template?: string) => {
    const key = JSON.stringify([problem, noteType.id, template])
    const group = found.get(key) ?? {
      problem,
      noteType: noteType.name,
      ...(template === undefined ? {} : { template }),
      cards: 0,
      noteIds: [],
    }
    found.set(key, group)
    group.cards++
    if (group.noteIds.length < LISTED && !group.noteIds.includes(noteId)) group.noteIds.push(noteId)
  }
  let cards = 0
  let cut = false
  for (const noteId of noteIds) {
    if (cards >= MAX_CARDS) {
      cut = true
      break
    }
    const note = await read.get('notes', noteId)
    const noteType = note && (await typeOf(note.noteTypeId))
    if (!note || !noteType) continue
    const slots = slotsOf(await read.where('cards', 'noteId', noteId), noteType, note)
    cards += slots.length
    const inFields = changedFields.has(noteId)
      ? fieldProblems(noteType, note, changedFields.get(noteId) ?? null, renderField)
      : []
    for (const slot of slots) {
      for (const problem of inFields) tell(problem, noteType, noteId)
      const problem = faceProblem(noteType, note, slot, renderField)
      if (problem) tell(problem, noteType, noteId, templateOf(noteType, slot)!.template.name)
    }
  }
  problems.push(...found.values())
  return {
    ...(problems.length > 0 ? { problems } : {}),
    ...(cut ? { cardsChecked: cards } : {}),
  }
}

function slotsOf(cards: readonly CardRow[], noteType: NoteType, note: NoteRow): string[] {
  const made = new Set(cardSlots(noteType, note.fields))
  return cards.filter((card) => !card.deleted && made.has(card.slot)).map((card) => card.slot)
}

function fieldProblems(
  noteType: NoteType,
  note: NoteRow,
  before: NoteRow | null,
  renderField: RenderField,
): string[] {
  return noteType.fields.flatMap((field) => {
    const value = note.fields[field.id] ?? ''
    if (!value.includes('<') || before?.fields[field.id] === value) return []
    const html = field.format === 'html'
    return lost(renderField(value, field.format), html).map(
      (problem) => `${field.name}: ${problem}`,
    )
  })
}
