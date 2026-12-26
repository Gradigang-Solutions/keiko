import {
  clozeFieldNames,
  renderCard,
  templateFieldNames,
  templateOf,
  unclosedClozes,
  type FieldFormat,
  type NoteType,
  type ReadTables,
} from '@keiko/core'
import { fieldToTextHtml } from '@keiko/markdown'
import { cardsOfNote, noteTypeOf } from './lookup.ts'

const CLOZE_SYNTAX = /\{\{c\d+(?:,\d+)*::/i

const MAX_FIELD: Record<FieldFormat, number> = { markdown: 50_000, html: 500_000 }

export const isTooLong = (value: string, format: FieldFormat) => value.length > MAX_FIELD[format]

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

export const withoutCode = (value: string, format: FieldFormat) =>
  outsideCode(fieldToTextHtml(value, format))

export interface NoteProblem {
  code: 'unclosed' | 'cloze' | 'long'
  message: string
  subject: string
  hidden?: true
}

type Shape = Pick<NoteType, 'fields' | 'templates'>

const fieldsNamed = (noteType: Shape, names: readonly string[]) =>
  noteType.fields.filter((field) => names.includes(field.name))

export function unclosedIn(
  noteType: Shape,
  values: Readonly<Record<string, string>>,
): NoteProblem[] {
  const shown = noteType.templates.flatMap(({ front, back }) => [
    ...clozeFieldNames(front),
    ...clozeFieldNames(back),
  ])
  const numbers = new Set(
    fieldsNamed(noteType, shown).flatMap((field) => {
      const value = values[field.id] ?? ''
      return MAY_HOLD_CLOZE.test(value) ? unclosedClozes(withoutCode(value, field.format)) : []
    }),
  )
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
    if (length <= MAX_FIELD[format]) return []
    const [is, most] = [length, MAX_FIELD[format]].map((n) => n.toLocaleString('en'))
    return [
      {
        code: 'long' as const,
        message: `${name}: ${is} characters, more than the ${most} a field in ${format} takes. Split it over several notes${format === 'html' ? ', or send a drawing as an image' : ''}.`,
        subject: id,
      },
    ]
  })
}

export async function noteProblems(read: ReadTables, noteId: string): Promise<NoteProblem[]> {
  const note = await read.get('notes', noteId)
  const noteType = note && !note.deleted ? await noteTypeOf(read, note.noteTypeId) : undefined
  if (!note || !noteType) return []
  const long = tooLong(noteType, note.fields)
  const fields = { ...note.fields, ...Object.fromEntries(long.map(({ subject }) => [subject, ''])) }
  if (noteType.kind === 'cloze') return [...long, ...unclosedIn(noteType, fields)]
  const holding = noteType.fields.filter((field) => {
    const value = fields[field.id] ?? ''
    return MAY_HOLD_CLOZE.test(value) && CLOZE_SYNTAX.test(withoutCode(value, field.format))
  })
  if (holding.length === 0) return long
  const found = new Map<string, NoteProblem>()
  for (const { slot } of await cardsOfNote(read, noteId)) {
    const template = templateOf(noteType, slot)?.template
    if (!template) continue
    const { question, back } = renderCard({
      noteType,
      values: fields,
      slot,
      tags: note.tags,
      deckPath: '',
      flag: null,
      renderField: withoutCode,
    })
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
