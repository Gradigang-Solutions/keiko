import {
  plainText,
  renderCard,
  templateFieldNames,
  templateOf,
  type FieldFormat,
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
const MAX_BUILT = 2_000_000

export const isTooLong = (value: string, format: FieldFormat) => value.length > MAX_FIELD[format]

type CardInput = Omit<Parameters<typeof renderCard>[0], 'renderField' | 'most'>

function htmlWeight(html: string): number {
  let tags = 0
  for (let at = html.indexOf('<'); at !== -1; at = html.indexOf('<', at + 1)) tags++
  return html.length / 10 + tags * 4
}

export const isTooLarge = (html: string) => htmlWeight(html) > MAX_CARD

const escaped = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;')

export interface Renderer {
  readonly pace: Pace
  html(value: string, format: FieldFormat): Promise<string>
  text(value: string, format: FieldFormat): Promise<string>
  plain(value: string, format: FieldFormat): Promise<string>
  drawn(html: string): Promise<string>
  removed(html: string): Promise<ReturnType<typeof removedFrom>>
  card(input: CardInput): Promise<RenderedCard | null>
  built(input: CardInput): RenderedCard | null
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
    if (format === 'html') return value
    const most = MAX_FIELD[format]
    const start = value.slice(0, most)
    try {
      return fieldToTextHtml(start, format, toHtml) + escaped(value.slice(most))
    } catch (error) {
      if (error instanceof RangeError) return escaped(value)
      throw error
    }
  }
  const fieldsOf = async (
    { noteType, values, slot }: CardInput,
    render: (value: string, format: FieldFormat) => Promise<string>,
  ) => {
    const template = templateOf(noteType, slot)?.template
    const shown = new Set(templateFieldNames(`${template?.front ?? ''}${template?.back ?? ''}`))
    const rendered: Record<string, string> = {}
    for (const { id, name, format } of noteType.fields)
      if (shown.has(name)) rendered[id] = await render(values[id] ?? '', format)
    return rendered
  }
  const built = (input: CardInput) => {
    const card = renderCard({ ...input, most: MAX_BUILT })
    return card.cut || isTooLarge(card.question) || isTooLarge(card.back) ? null : card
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
    built,
    async card(input) {
      const long = input.noteType.fields.some(({ id, format }) =>
        isTooLong(input.values[id] ?? '', format),
      )
      if (long || !built(input)) return null
      return built({ ...input, values: await fieldsOf(input, html) })
    },
    async cardText(input, change = (source) => source) {
      const values = await fieldsOf(input, async (value, format) =>
        change(await text(value, format)),
      )
      return renderCard({ ...input, values, most: MAX_BUILT })
    },
  }
}
