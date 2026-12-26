import { withoutComments } from './text.ts'
import {
  clozeFieldNames,
  clozeNumbersIn,
  renderTemplate,
  showsContent,
  SPECIAL_FIELDS,
  templateFieldNames,
} from './templates.ts'
import { mediaNamesIn } from './media.ts'

export const fieldFormats = ['markdown', 'html'] as const
export type FieldFormat = (typeof fieldFormats)[number]

/** @public Named in the declarations emitted for what returns it. */
export interface NoteTypeField {
  id: string
  name: string
  format: FieldFormat
}

export interface NoteTypeTemplate {
  id: string
  name: string
  front: string
  back: string
}

export interface NoteTypeSnapshot {
  name: string
  kind: 'normal' | 'cloze'
  fields: NoteTypeField[]
  templates: NoteTypeTemplate[]
  css: string
  colors?: NoteTypeColors
  autoplay?: boolean
  createdAt: number
}

export interface NoteTypeColors {
  paper?: boolean
  text?: boolean
  drawings?: boolean
}

export function colorsOf(type: Pick<NoteTypeSnapshot, 'colors'>): Required<NoteTypeColors> {
  return {
    paper: type.colors?.paper !== false,
    text: type.colors?.text !== false,
    drawings: type.colors?.drawings !== false,
  }
}

export type NoteType = NoteTypeSnapshot & { id: string; builtIn: boolean }

const CSS = '.card { font-size: 1.2rem; text-align: center; }'
const answer = (front: string, back: string) => `${front}\n\n<hr id="answer">\n\n${back}`

export const builtInNoteTypes: readonly NoteType[] = [
  {
    id: 'basic',
    builtIn: true,
    name: 'Basic',
    kind: 'normal',
    fields: [
      { id: 'front', name: 'Front', format: 'markdown' },
      { id: 'back', name: 'Back', format: 'markdown' },
    ],
    templates: [
      {
        id: 'card1',
        name: 'Card 1',
        front: '{{Front}}',
        back: answer('{{FrontSide}}', '{{Back}}'),
      },
    ],
    css: CSS,
    createdAt: 0,
  },
  {
    id: 'basicReverse',
    builtIn: true,
    name: 'Basic (and reversed card)',
    kind: 'normal',
    fields: [
      { id: 'front', name: 'Front', format: 'markdown' },
      { id: 'back', name: 'Back', format: 'markdown' },
    ],
    templates: [
      {
        id: 'card1',
        name: 'Card 1',
        front: '{{Front}}',
        back: answer('{{FrontSide}}', '{{Back}}'),
      },
      {
        id: 'card2',
        name: 'Card 2',
        front: '{{Back}}',
        back: answer('{{FrontSide}}', '{{Front}}'),
      },
    ],
    css: CSS,
    createdAt: 0,
  },
  {
    id: 'cloze',
    builtIn: true,
    name: 'Cloze',
    kind: 'cloze',
    fields: [
      { id: 'text', name: 'Text', format: 'markdown' },
      { id: 'extra', name: 'Back Extra', format: 'markdown' },
    ],
    templates: [
      {
        id: 'cloze',
        name: 'Cloze',
        front: '{{cloze:Text}}',
        back: '{{cloze:Text}}\n\n{{Back Extra}}',
      },
    ],
    css: `${CSS}\n.cloze { font-weight: bold; color: blue; }`,
    createdAt: 0,
  },
]

export const builtInNoteTypeIds: ReadonlySet<string> = new Set(builtInNoteTypes.map((t) => t.id))

export function fieldsByName(
  noteType: Pick<NoteTypeSnapshot, 'fields'>,
  values: Readonly<Record<string, string>>,
): Record<string, string> {
  return Object.fromEntries(noteType.fields.map((field) => [field.name, values[field.id] ?? '']))
}

const clozeSlot = (n: number) => `c${n}`

// As in Anki: a template whose front shows no field content makes no card.
export function cardSlots(
  noteType: Pick<NoteTypeSnapshot, 'kind' | 'fields' | 'templates'>,
  values: Readonly<Record<string, string>>,
): string[] {
  const fields = fieldsByName(noteType, values)
  if (noteType.kind === 'cloze') {
    const template = noteType.templates[0]
    if (!template) return []
    const numbers = new Set<number>()
    for (const name of clozeFieldNames(template.front)) {
      for (const n of clozeNumbersIn(fields[name] ?? '')) numbers.add(n)
    }
    return [...numbers].toSorted((a, b) => a - b).map(clozeSlot)
  }
  return noteType.templates
    .filter((template) => showsContent(template.front, { fields, side: 'front' }))
    .map((template) => template.id)
}

export function templateOf(
  noteType: Pick<NoteTypeSnapshot, 'kind' | 'templates'>,
  slot: string,
): { template: NoteTypeTemplate; cloze?: number } | undefined {
  if (noteType.kind === 'cloze') {
    const match = /^c(\d+)$/.exec(slot)
    const template = noteType.templates[0]
    return match && template ? { template, cloze: Number(match[1]) } : undefined
  }
  const template = noteType.templates.find((t) => t.id === slot)
  return template ? { template } : undefined
}

export const flagColors = ['red', 'orange', 'green', 'blue', 'pink', 'turquoise', 'purple'] as const
export type FlagColor = (typeof flagColors)[number]

export interface RenderedCard {
  question: string
  back: string
  aboveLine: string | null
  addedAbove: string | null
  /** The whole back when there's no answer line, as Anki shows it. */
  answer: string
  media: string[]
  cut: boolean
}

const ANSWER_LINE = /<hr\b[^>]*?\bid\s*=\s*(["']?)answer\1(?=[\s/>])[^>]*>/i

const VOID = new Set(
  'area base br col embed hr img input link meta param source track wbr'.split(' '),
)

function splitAtAnswerLine(back: string): { aboveLine: string | null; answer: string } {
  const line = ANSWER_LINE.exec(back)
  if (!line) return { aboveLine: null, answer: back }
  const above = back.slice(0, line.index)
  const open: { name: string; tag: string }[] = []
  const markup = withoutComments(above)
  for (const tag of markup.matchAll(/<(\/?)([a-z][\w:-]*)\b[^>]*?(\/?)>/gi)) {
    const name = tag[2]!.toLowerCase()
    if (tag[1]) {
      const at = open.findLastIndex((element) => element.name === name)
      if (at >= 0) open.length = at
    } else if (!tag[3] && !VOID.has(name)) open.push({ name, tag: tag[0] })
  }
  return {
    aboveLine: above,
    answer: open.map((element) => element.tag).join('') + back.slice(line.index + line[0].length),
  }
}

export function renderCard(input: {
  noteType: Pick<NoteTypeSnapshot, 'name' | 'kind' | 'fields' | 'templates'>
  values: Readonly<Record<string, string>>
  slot: string
  tags: readonly string[]
  deckPath: string
  flag: FlagColor | null
  renderField?: (value: string, format: FieldFormat) => string
  most?: number
}): RenderedCard {
  const found = templateOf(input.noteType, input.slot)
  if (!found)
    return {
      question: '',
      back: '',
      aboveLine: null,
      addedAbove: null,
      answer: '',
      media: [],
      cut: false,
    }
  const { renderField } = input
  const values = renderField
    ? Object.fromEntries(
        input.noteType.fields.map((field) => [
          field.id,
          renderField(input.values[field.id] ?? '', field.format),
        ]),
      )
    : input.values
  const fields = fieldsByName(input.noteType, values)
  const special = {
    Tags: input.tags.join(' '),
    Type: input.noteType.name,
    Deck: input.deckPath,
    Subdeck: input.deckPath.split('::').at(-1) ?? '',
    Card: found.template.name,
    CardFlag: input.flag ? `flag${flagColors.indexOf(input.flag) + 1}` : '',
  }
  const base = {
    fields,
    special,
    ...(found.cloze ? { cloze: found.cloze } : {}),
    ...(input.most === undefined ? {} : { most: input.most }),
  }
  const front = renderTemplate(found.template.front, { ...base, side: 'front' })
  const question = front.html
  const back = renderTemplate(found.template.back, { ...base, side: 'back', frontSide: question })
  const split = splitAtAnswerLine(back.html)
  return {
    question,
    back: back.html,
    ...split,
    addedAbove:
      split.aboveLine !== null && found.template.back.includes('FrontSide')
        ? splitAtAnswerLine(
            renderTemplate(found.template.back, { ...base, side: 'back', frontSide: '' }).html,
          ).aboveLine
        : split.aboveLine,
    media: [...mediaNamesIn(`${question}\n${back.html}`)],
    cut: front.cut || back.cut,
  }
}

const FIELD_NAME = /^[^:{}"#^/\s][^:{}"]*$/

export function fieldNameProblem(name: string): string | null {
  if (!FIELD_NAME.test(name)) return 'A field name can’t start with #, ^, / or contain :, {, } or "'
  const special = [...SPECIAL_FIELDS].find((s) => s.toLowerCase() === name.toLowerCase())
  return special ? `"${special}" is a special field templates fill in themselves` : null
}

const repeated = (names: string[]) =>
  names.find((name, i) => names.findIndex((n) => n.toLowerCase() === name.toLowerCase()) !== i)

export function noteTypeProblem(
  type: Pick<NoteTypeSnapshot, 'kind' | 'fields' | 'templates'>,
): string | null {
  const field = repeated(type.fields.map((f) => f.name))
  if (field) return `Two fields are named "${field}"`
  const template = repeated(type.templates.map((t) => t.name))
  if (template) return `Two card templates are named "${template}"`
  for (const f of type.fields) {
    const problem = fieldNameProblem(f.name)
    if (problem) return problem
  }
  const names = new Set(type.fields.map((f) => f.name))
  for (const t of type.templates) {
    for (const name of [...templateFieldNames(t.front), ...templateFieldNames(t.back)]) {
      if (names.has(name)) continue
      const near = type.fields.find((f) => f.name.toLowerCase() === name.toLowerCase())
      return near
        ? `The ${t.name} template shows {{${name}}}, but the field is named "${near.name}"`
        : `The ${t.name} template shows a field "${name}" this note type doesn't have`
    }
  }
  if (type.kind === 'cloze') {
    if (type.templates.length !== 1) return 'A cloze note type has exactly one template'
    if (clozeFieldNames(type.templates[0]!.front).length === 0) {
      return 'A cloze note type’s template shows a field through the cloze filter ({{cloze:Text}})'
    }
  }
  return null
}
