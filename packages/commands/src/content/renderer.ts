import {
  plainText,
  renderCard,
  templateFieldNames,
  templateOf,
  type FieldFormat,
  type NoteType,
  type RenderedCard,
} from '@keiko/core'
import {
  fieldToHtml,
  fieldToTextHtml,
  markdownToHtml,
  removedFrom,
  renderHtml,
} from '@keiko/markdown'
import type { Pace } from '../pace.ts'

export const MAX_FIELD: Record<FieldFormat, number> = { markdown: 50_000, html: 500_000 }
const MAX_CARD = 200_000

export const isTooLong = (value: string, format: FieldFormat) => value.length > MAX_FIELD[format]

type CardInput = Omit<Parameters<typeof renderCard>[0], 'renderField'>

function htmlWeight(html: string): number {
  let tags = 0
  for (let at = html.indexOf('<'); at !== -1; at = html.indexOf('<', at + 1)) tags++
  return html.length / 10 + tags * 4
}

const weightOf = (value: string, format: FieldFormat) =>
  format === 'html' ? htmlWeight(value) : value.length

export const isTooLarge = (html: string) => htmlWeight(html) > MAX_CARD

interface Uses {
  template: number
  fields: ReadonlyMap<string, number>
}

function usesOn(noteType: Pick<NoteType, 'kind' | 'fields' | 'templates'>, slot: string): Uses {
  const template = templateOf(noteType, slot)?.template
  if (!template) return { template: 0, fields: new Map() }
  const fronts = template.back.split(/\{\{\s*FrontSide\s*\}\}/).length
  const counted = new Map<string, number>()
  const count = (text: string, times: number) => {
    for (const [, name] of text.matchAll(/\{\{(?![#^/])(?:[^{}]*:)?([^{}]*)\}\}/g))
      counted.set(name!.trim(), (counted.get(name!.trim()) ?? 0) + times)
  }
  count(template.front, fronts)
  count(template.back, 1)
  for (const name of templateFieldNames(`${template.front}${template.back}`))
    if (!counted.has(name)) counted.set(name, 0)
  return {
    template: htmlWeight(template.front) * fronts + htmlWeight(template.back),
    fields: new Map(
      noteType.fields.flatMap(({ id, name }) => {
        const uses = counted.get(name)
        return uses === undefined ? [] : [[id, uses] as const]
      }),
    ),
  }
}

function weightOn({ noteType, values, slot }: CardInput, rendered = false): number {
  const { template, fields } = usesOn(noteType, slot)
  let weight = template
  for (const { id, format } of noteType.fields) {
    const uses = fields.get(id)
    if (uses === undefined) continue
    weight += uses * weightOf(values[id] ?? '', rendered ? 'html' : format)
  }
  return weight
}

const escaped = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;')

export interface Renderer {
  readonly pace: Pace
  html(value: string, format: FieldFormat): Promise<string>
  text(value: string, format: FieldFormat): Promise<string>
  plain(value: string, format: FieldFormat): Promise<string>
  drawn(html: string): Promise<string>
  removed(html: string): Promise<ReturnType<typeof removedFrom>>
  card(input: CardInput): Promise<RenderedCard | null>
  asWritten(input: CardInput): string
  cardText(input: CardInput, change?: (html: string) => string): Promise<RenderedCard>
}

export function createRenderer(pace: Pace): Renderer {
  const known = new Map<string, string>()
  const toHtml = (value: string) => {
    const before = known.get(value)
    if (before !== undefined) return before
    const made = markdownToHtml(value)
    known.set(value, made)
    return made
  }
  const html = async (value: string, format: FieldFormat) => {
    await pace.breathe()
    return fieldToHtml(value, format, toHtml)
  }
  const text = async (value: string, format: FieldFormat) => {
    await pace.breathe()
    if (!isTooLong(value, format)) return fieldToTextHtml(value, format, toHtml)
    const most = MAX_FIELD[format]
    return fieldToTextHtml(value.slice(0, most), format, toHtml) + escaped(value.slice(most))
  }
  const fieldsOf = async (
    { noteType, values, slot }: CardInput,
    render: (value: string, format: FieldFormat) => Promise<string>,
  ) => {
    const { fields } = usesOn(noteType, slot)
    const rendered: Record<string, string> = {}
    for (const { id, format } of noteType.fields)
      rendered[id] = fields.has(id) ? await render(values[id] ?? '', format) : (values[id] ?? '')
    return rendered
  }
  return {
    pace,
    html,
    text,
    plain: async (value, format) => plainText(await text(value, format)),
    async drawn(source) {
      await pace.breathe()
      return renderHtml(source, { media: (name) => name })
    },
    async removed(source) {
      await pace.breathe()
      return removedFrom(source)
    },
    async card(input) {
      const { fields } = usesOn(input.noteType, input.slot)
      const long = input.noteType.fields.some(
        ({ id, format }) => fields.has(id) && isTooLong(input.values[id] ?? '', format),
      )
      if (long || weightOn(input) > MAX_CARD) return null
      const values = await fieldsOf(input, html)
      return weightOn({ ...input, values }, true) > MAX_CARD
        ? null
        : renderCard({ ...input, values })
    },
    asWritten(input) {
      if (weightOn(input) <= MAX_CARD) {
        const { question, back } = renderCard(input)
        return `${question}\n${back}`
      }
      const { fields } = usesOn(input.noteType, input.slot)
      const template = templateOf(input.noteType, input.slot)?.template
      return [
        template?.front,
        template?.back,
        ...[...fields.keys()].map((id) => input.values[id]),
      ].join('\n')
    },
    async cardText(input, change = (source) => source) {
      const values = await fieldsOf(input, async (value, format) =>
        change(await text(value, format)),
      )
      const weight = weightOn({ ...input, values }, true)
      if (weight <= MAX_CARD) return renderCard({ ...input, values })
      const share = MAX_CARD / weight
      return renderCard({
        ...input,
        values: Object.fromEntries(
          Object.entries(values).map(([id, value]) => [id, value.slice(0, value.length * share)]),
        ),
      })
    },
  }
}
