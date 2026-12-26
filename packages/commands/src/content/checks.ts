import {
  clozeFieldNames,
  templateFieldNames,
  templateOf,
  unclosedClozes,
  type FieldFormat,
  type NoteType,
  type ReadTables,
} from '@keiko/core'
import { cardsOfNote, noteTypeOf } from './lookup.ts'
import { isTooLong, MAX_FIELD, type Renderer } from './renderer.ts'

const CLOZE_SYNTAX = /\{\{c\d+(?:,\d+)*::/i

const MAY_HOLD_CLOZE = /[{&\\]/

function outsideCode(html: string): string {
  const closing = { pre: /<\/pre\s*>/gi, code: /<\/code\s*>/gi }
  const unclosed = new Set<string>()
  const opening = /<(pre|code)\b/gi
  let out = ''
  let last = 0
  for (let match = opening.exec(html); match; match = opening.exec(html)) {
    const tag = match[1]!.toLowerCase() as keyof typeof closing
    if (unclosed.has(tag)) continue
    closing[tag].lastIndex = opening.lastIndex
    if (!closing[tag].exec(html)) {
      unclosed.add(tag)
      continue
    }
    out += `${html.slice(last, match.index)} `
    last = opening.lastIndex = closing[tag].lastIndex
  }
  return out + html.slice(last)
}

export const withoutCode = async (renderer: Renderer, value: string, format: FieldFormat) =>
  outsideCode(await renderer.text(value, format))

export interface NoteProblem {
  code: 'unclosed' | 'cloze' | 'long'
  message: string
  subject: string
  size?: number
  hidden?: true
}

type Shape = Pick<NoteType, 'fields' | 'templates'>

const fieldsNamed = (noteType: Shape, names: readonly string[]) =>
  noteType.fields.filter((field) => names.includes(field.name))

export async function unclosedIn(
  renderer: Renderer,
  noteType: Shape,
  values: Readonly<Record<string, string>>,
): Promise<NoteProblem[]> {
  const shown = noteType.templates.flatMap(({ front, back }) => [
    ...clozeFieldNames(front),
    ...clozeFieldNames(back),
  ])
  const numbers = new Set<number>()
  for (const field of fieldsNamed(noteType, shown)) {
    const value = values[field.id] ?? ''
    if (!MAY_HOLD_CLOZE.test(value)) continue
    for (const n of unclosedClozes(await withoutCode(renderer, value, field.format))) numbers.add(n)
  }
  return [...numbers]
    .toSorted((a, b) => a - b)
    .map((n) => ({
      code: 'unclosed',
      message: `c${n}: a cloze deletion isn’t closed. Write {{c${n}::answer}}.`,
      subject: `c${n}`,
    }))
}

function tooLong({ fields }: Shape, values: Readonly<Record<string, string>>): NoteProblem[] {
  return fields.flatMap(({ id, name, format }) => {
    const { length } = values[id] ?? ''
    if (!isTooLong(values[id] ?? '', format)) return []
    const [is, most] = [length, MAX_FIELD[format]].map((n) => n.toLocaleString('en'))
    return [
      {
        code: 'long' as const,
        message: `${name}: ${is} characters, more than the ${most} a field in ${format} takes. Split it over several notes${format === 'html' ? ', or send a drawing as an image' : ''}.`,
        subject: id,
        size: length,
      },
    ]
  })
}

export async function longProblems(read: ReadTables, noteId: string): Promise<NoteProblem[]> {
  const note = await read.get('notes', noteId)
  const noteType = note && !note.deleted ? await noteTypeOf(read, note.noteTypeId) : undefined
  return note && noteType
    ? tooLong(noteType, note.fields).map((problem) => ({
        ...problem,
        subject: note.fields[problem.subject]!,
      }))
    : []
}

export async function noteProblems(
  read: ReadTables,
  noteId: string,
  renderer: Renderer,
): Promise<NoteProblem[]> {
  const note = await read.get('notes', noteId)
  const noteType = note && !note.deleted ? await noteTypeOf(read, note.noteTypeId) : undefined
  if (!note || !noteType) return []
  const long = tooLong(noteType, note.fields)
  const fields = { ...note.fields, ...Object.fromEntries(long.map(({ subject }) => [subject, ''])) }
  if (noteType.kind === 'cloze') return [...long, ...(await unclosedIn(renderer, noteType, fields))]
  const holding: NoteType['fields'][number][] = []
  for (const field of noteType.fields) {
    const value = fields[field.id] ?? ''
    if (
      MAY_HOLD_CLOZE.test(value) &&
      CLOZE_SYNTAX.test(await withoutCode(renderer, value, field.format))
    )
      holding.push(field)
  }
  if (holding.length === 0) return long
  const found = new Map<string, NoteProblem>()
  for (const { slot } of await cardsOfNote(read, noteId)) {
    const template = templateOf(noteType, slot)?.template
    if (!template) continue
    const { question, back } = await renderer.cardText(
      { noteType, values: fields, slot, tags: note.tags, deckPath: '', flag: null },
      outsideCode,
    )
    if (!CLOZE_SYNTAX.test(question + back)) continue
    const shown = [...templateFieldNames(template.front), ...templateFieldNames(template.back)]
    for (const field of holding) {
      if (found.has(field.id) || !shown.includes(field.name)) continue
      found.set(field.id, {
        code: 'cloze',
        message: `${template.name}: cloze deletions only work in a cloze note type.`,
        subject: field.id,
      })
    }
  }
  return [
    ...long,
    ...holding.map(
      (field): NoteProblem =>
        found.get(field.id) ?? { code: 'cloze', message: '', subject: field.id, hidden: true },
    ),
  ]
}
