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
import type { Pace } from '../pace.ts'
import { isTooLong } from './checks.ts'
import { noteTypeOf } from './lookup.ts'

const LISTED = 5
const MAX_CARDS = 5000
const MAX_CHARACTERS = 40_000_000
const MAX_MS = 5000
const MAX_PROBLEMS = 30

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
  moreProblems?: number
  cardsChecked?: number
}

const DRAWS =
  /<(?:img|video|audio|button|hr|path|line|rect|circle|ellipse|polyline|polygon)\b|\s(?:class|style)=/i

const hasText = (html: string) =>
  html.replace(/<[^<>]*>/g, '').replace(/&nbsp;|&#xa0;|\s/gi, '') !== ''

const drawnBy = (html: string) => renderHtml(html, { media: (name) => name })

const showsNothing = (html: string) => {
  const drawn = drawnBy(html)
  return !DRAWS.test(drawn) && !hasText(drawn)
}

const NOTHING_ON_FRONT = 'The front shows nothing'
const NOTHING_ON_BACK = 'The back adds nothing to the front'

function faceProblem(
  noteType: NoteType,
  note: NoteRow,
  slot: string,
  renderField: RenderField,
): { problem: string | null; characters: number } {
  const { question, back, aboveLine, answer } = renderCard({
    noteType,
    values: note.fields,
    slot,
    tags: note.tags,
    deckPath: '',
    flag: null,
    renderField,
  })
  const problem = () => {
    if (showsNothing(question)) return NOTHING_ON_FRONT
    if (aboveLine !== null && !showsNothing(answer)) return null
    const shown = aboveLine ?? back
    return shown === question || drawnBy(shown).trim() === drawnBy(question).trim()
      ? NOTHING_ON_BACK
      : null
  }
  return { problem: problem(), characters: question.length + back.length }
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

interface Finding {
  say: (names: string) => string
  names: readonly string[]
}

const listed = (names: readonly string[]) =>
  names.length > LISTED
    ? `${names.slice(0, LISTED).join(', ')} and ${names.length - LISTED} more`
    : names.join(', ')

const REMOVED = (names: string) => `Keiko removes ${names}`
const RENAMED = (names: string) =>
  `Keiko renames ids (${names}), so CSS can't reach them: use a class`
const BY_URL = (names: string) =>
  `url() can't show a file of the library (${names}): use <img src="name">`
const IN_ATTRIBUTE = (names: string) =>
  `Markdown fields are inside an attribute (${names}), which breaks it: give them the format html`
const TOO_DEEP = 'Its elements are nested too deeply for Keiko to show'

const finding = (say: Finding['say'], names: readonly string[]): Finding[] =>
  names.length > 0 ? [{ say, names }] : []

const namesId = (css: string, id: string) =>
  css
    .split(`#${id}`)
    .slice(1)
    .some((rest) => !/^[\w-]/.test(rest))

function lost(html: string, css: string): Finding[] {
  if (!html.includes('<')) return []
  const removed = removedFrom(html)
  return [
    ...finding(REMOVED, [...removed.tags.map((tag) => `<${tag}>`), ...removed.attributes]),
    ...finding(
      RENAMED,
      removed.ids.filter((id) => namesId(css, id)),
    ),
  ]
}

function withoutComments(css: string): string {
  let out = ''
  let at = 0
  for (;;) {
    const start = css.indexOf('/*', at)
    if (start < 0) return out + css.slice(at)
    out += css.slice(at, start)
    const end = css.indexOf('*/', start + 2)
    if (end < 0) return out
    at = end + 2
  }
}

const FONT_FACE = /@font-face\s*\{[^{}]*\}/gi
const URL_NAME = /\burl\(\s*["']?([^"'()]+)/gi

function filesByUrl(css: string): Finding[] {
  const names = [...withoutComments(css).replace(FONT_FACE, '').matchAll(URL_NAME)].map((match) =>
    match[1]!.trim(),
  )
  return finding(
    BY_URL,
    [...new Set(names)].filter((name) => !/^(?:[a-z][a-z0-9+.-]*:|\/\/|#|\{\{)/i.test(name)),
  )
}

const TAG = /<[a-z][^<>]*>/gi
const PLAIN_FIELD = /\{\{\s*([^{}#^/:\s][^{}:]*)\}\}/g

function markdownInAttributes(noteType: NoteType, html: string): Finding[] {
  const markdown = new Set(
    noteType.fields.filter(({ format }) => format === 'markdown').map(({ name }) => name),
  )
  const names = [...html.matchAll(TAG)]
    .flatMap(([tag]) => [...tag.matchAll(PLAIN_FIELD)].map((match) => match[1]!.trim()))
    .filter((name) => markdown.has(name))
  return finding(
    IN_ATTRIBUTE,
    [...new Set(names)].map((name) => `{{${name}}}`),
  )
}

function samplesOf(noteType: NoteType, template: NoteTypeTemplate): string {
  const cloze = noteType.kind === 'cloze'
  return [cloze ? '{{c1::x}}' : 'x', '']
    .map((value) => {
      const { question, back } = renderCard({
        noteType,
        values: Object.fromEntries(noteType.fields.map((field) => [field.id, value])),
        slot: cloze ? 'c1' : template.id,
        tags: [],
        deckPath: '',
        flag: null,
      })
      return `${question}\n${back}`
    })
    .join('\n')
}

function typeProblems({ noteType, templates, css }: ChangedType): CardProblem[] {
  const told = (found: readonly Finding[], template?: NoteTypeTemplate) =>
    found.map(({ say, names }) => ({
      problem: say(listed(names)),
      noteType: noteType.name,
      ...(template ? { template: template.name } : {}),
    }))
  const styles = withoutComments(noteType.css)
  const own = templates.flatMap((template) => {
    const written = `${template.front}\n${template.back}`
    const removed = unlessTooDeep(() => lost(samplesOf(noteType, template), styles))
    return told(
      [
        ...markdownInAttributes(noteType, written),
        ...(removed ?? [{ say: () => TOO_DEEP, names: [''] }]),
        ...filesByUrl(written),
      ],
      template,
    )
  })
  return css ? [...own, ...told(filesByUrl(noteType.css))] : own
}

function unlessTooDeep<T>(work: () => T): T | null {
  try {
    return work()
  } catch (error) {
    if (error instanceof RangeError) return null
    throw error
  }
}

interface ChangedType {
  noteType: NoteType
  templates: readonly NoteTypeTemplate[]
  css: boolean
}

export interface Scope {
  types: readonly ChangedType[]
  notes: ReadonlyMap<string, NoteRow | null | undefined>
}

const live = <T extends { deleted?: boolean }>(row: unknown): T | null =>
  row && !(row as T).deleted ? (row as T) : null

async function scopeOf(read: ReadTables, changes: readonly ChangedRow[]): Promise<Scope> {
  const notes = new Map<string, NoteRow | null | undefined>()
  const types: ChangedType[] = []
  for (const { table, id, before, after } of changes)
    if (table === 'notes' && live(after)) notes.set(id, live<NoteRow>(before))
  for (const { table, id, before, after } of changes) {
    if (table !== 'noteTypes' || !live(after)) continue
    const noteType = await noteTypeOf(read, id)
    if (!noteType) continue
    const old = live<NoteTypeRow>(before)
    const templates = noteType.templates.filter((template) => {
      const was = old?.templates.find((one) => one.id === template.id)
      return !was || was.front !== template.front || was.back !== template.back
    })
    types.push({ noteType, templates, css: old?.css !== noteType.css })
    if (templates.length === 0) continue
    for (const note of await read.where('notes', 'noteTypeId', id))
      if (!note.deleted && !notes.has(note.id)) notes.set(note.id, undefined)
  }
  return { types, notes }
}

export async function cardProblems(
  read: ReadTables,
  changes: readonly ChangedRow[],
  pace: Pace,
): Promise<FoundProblems> {
  return problemsIn(read, await scopeOf(read, changes), pace)
}

export function tellProblems() {
  interface Group {
    say: Finding['say']
    names: Set<string>
    noteType: string
    template: string | undefined
    cards: Set<string>
    noteIds: Set<string>
  }
  const groups = new Map<string, Group>()
  return {
    tell(
      { say, names }: Finding,
      { noteType, noteId, slot }: { noteType: NoteType; noteId: string; slot: string },
      at: { template?: string; field?: string; own?: boolean } = {},
    ) {
      const kind = say(at.field ?? '')
      const key = JSON.stringify([kind, noteType.id, at.template])
      const group = groups.get(key) ?? {
        say,
        names: new Set(),
        noteType: noteType.name,
        template: at.template,
        cards: new Set(),
        noteIds: new Set(),
      }
      groups.set(key, group)
      for (const name of names) group.names.add(name)
      group.cards.add(`${noteId}/${slot}`)
      if (at.own !== false && group.noteIds.size < LISTED) group.noteIds.add(noteId)
    },
    told: (): CardProblem[] =>
      [...groups.values()].map(({ say, names, noteType, template, cards, noteIds }) => ({
        problem: say(listed([...names])),
        noteType,
        ...(template === undefined ? {} : { template }),
        cards: cards.size,
        ...(noteIds.size > 0 ? { noteIds: [...noteIds] } : {}),
      })),
  }
}

export async function problemsIn(
  read: ReadTables,
  { types, notes }: Scope,
  pace: Pace,
): Promise<FoundProblems> {
  const known = new Map<string, Promise<NoteType | undefined>>()
  const typeOf = (id: string) => {
    if (!known.has(id)) known.set(id, noteTypeOf(read, id))
    return known.get(id)!
  }
  const renderField = rememberedFields()
  const { tell, told } = tellProblems()
  const started = pace.spent()
  const size = { cards: 0, characters: 0 }
  let cut = false
  for (const [noteId, before] of notes) {
    await pace.breathe()
    if (
      size.cards >= MAX_CARDS ||
      size.characters >= MAX_CHARACTERS ||
      pace.spent() - started > MAX_MS
    ) {
      cut = true
      break
    }
    const note = await read.get('notes', noteId)
    const noteType = note && (await typeOf(note.noteTypeId))
    if (!note || !noteType) continue
    if (noteType.fields.some(({ id, format }) => isTooLong(note.fields[id] ?? '', format))) {
      cut = true
      continue
    }
    const slots = slotsOf(await read.where('cards', 'noteId', noteId), noteType, note)
    size.cards += slots.length
    const checked = unlessTooDeep(() => {
      const inFields =
        before === undefined ? [] : fieldProblems(noteType, note, before, renderField)
      for (const slot of slots) {
        const at = { noteType, noteId, slot }
        for (const { field, found } of inFields) tell(found, at, { field })
        const { problem, characters } = faceProblem(noteType, note, slot, renderField)
        size.characters += characters
        const template = templateOf(noteType, slot)!.template.name
        if (problem) tell({ say: () => problem, names: [] }, at, { template })
      }
      return true
    })
    if (!checked)
      for (const slot of slots) tell({ say: () => TOO_DEEP, names: [] }, { noteType, noteId, slot })
  }
  const problems = [...types.flatMap(typeProblems), ...told()]
  const more = problems.length - MAX_PROBLEMS
  return {
    ...(problems.length > 0 ? { problems: problems.slice(0, MAX_PROBLEMS) } : {}),
    ...(more > 0 ? { moreProblems: more } : {}),
    ...(cut ? { cardsChecked: size.cards } : {}),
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
): { field: string; found: Finding }[] {
  const css = withoutComments(noteType.css)
  return noteType.fields.flatMap((field) => {
    const value = note.fields[field.id] ?? ''
    if (!value.includes('<') || before?.fields[field.id] === value) return []
    return lost(renderField(value, field.format), field.format === 'html' ? css : '').map(
      ({ say, names }) => ({
        field: field.name,
        found: { say: (all: string) => `${field.name}: ${say(all)}`, names },
      }),
    )
  })
}
