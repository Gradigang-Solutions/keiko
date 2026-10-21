import {
  clozeFieldNames,
  clozeNumbersIn,
  renderTemplate,
  SPECIAL_FIELDS,
  templateFieldNames,
} from './templates.ts'
import { mediaNamesIn } from './media.ts'

export const fieldFormats = ['markdown', 'html'] as const
export type FieldFormat = (typeof fieldFormats)[number]

export interface NoteTypeField {
  /** Stable: notes keep values by field id, so renaming a field touches no note. */
  id: string
  name: string
  /** Markdown for fields written in Keiko; HTML for imported ones (never read as Markdown). */
  format: FieldFormat
}

export interface NoteTypeTemplate {
  /** Stable: a card names its template by id. */
  id: string
  name: string
  front: string
  back: string
}

/** A note type (import.md §2): fields, card templates and styling. */
export interface NoteTypeSnapshot {
  name: string
  /** `cloze`: one card per cloze number, from its single template. */
  kind: 'normal' | 'cloze'
  fields: NoteTypeField[]
  templates: NoteTypeTemplate[]
  css: string
  /** How its own colours meet the theme (`colorsOf`); each on unless false. */
  colors?: NoteTypeColors
  /**
   * Whether its cards' sounds play on their own: as Review's setting says on each device (unless
   * false), or never (the sound is a hint, or the answer).
   */
  autoplay?: boolean
  createdAt: number
}

/**
 * How a note type's own colours meet the theme (`themeColors` in `packages/markdown`), each on
 * unless false, for a design whose colours are meant:
 * - `paper`: a plain white background and black text give way to the theme's paper and ink;
 * - `text`: other text colours keep their hue with a lightness that reads on the theme;
 * - `drawings`: on the dark theme, pictures drawn on white turn light on dark.
 */
export interface NoteTypeColors {
  paper?: boolean
  text?: boolean
  drawings?: boolean
}

/** A note type's colour choices, each on unless set to false. */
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

/**
 * Built-in note types: defined here, the same on every device, never events. They can't be
 * changed; users duplicate one to make their own.
 */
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

/** A note's field values by field name (as templates and callers name them). */
export function fieldsByName(
  noteType: Pick<NoteTypeSnapshot, 'fields'>,
  values: Readonly<Record<string, string>>,
): Record<string, string> {
  return Object.fromEntries(noteType.fields.map((field) => [field.name, values[field.id] ?? '']))
}

/** The slot of the card asking cloze number `n`. */
export const clozeSlot = (n: number) => `c${n}`

/**
 * The cards a note has, by slot (a template id, or `c1`, `c2`… for a cloze type): as in Anki, a
 * template whose front shows no field content makes no card, and a cloze type makes one card per
 * cloze number found in the fields its template passes through the cloze filter.
 */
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
    .filter((template) => renderTemplate(template.front, { fields, side: 'front' }).usesContent)
    .map((template) => template.id)
}

/** The template a slot uses, and the cloze number it asks (cloze types). */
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

/**
 * A card rendered, in parts: what each interface shows or reads (Review, the AI, the checks) is
 * taken from here, never worked out again from the HTML. HTML, fields' own Markdown rendered as
 * `renderField` does (as written without it).
 */
export interface RenderedCard {
  /** The front: the question. */
  question: string
  /** The whole back. */
  back: string
  /**
   * What the back shows above its answer line (`<hr id=answer>`, at any depth): usually the
   * question again. Null when it has none.
   */
  aboveLine: string | null
  /**
   * What the back shows below its answer line, inside the elements the line sits in (opened
   * again, so a `<div class>` around it still styles it); the whole back when it has none, as
   * Anki shows it.
   */
  answer: string
  /** A cloze card's answer: the content of each of its deletions, in order; empty otherwise. */
  clozes: string[]
  /** The media files the faces name (fields', templates'), each once. */
  media: string[]
}

/** Anki's answer line: an `<hr>` with the id `answer`, quoted or not. */
const ANSWER_LINE = /<hr\b[^>]*?\bid\s*=\s*(["']?)answer\1(?=[\s/>])[^>]*>/i

/** Elements that never hold content, so never stay open. */
const VOID = new Set(
  'area base br col embed hr img input link meta param source track wbr'.split(' '),
)

/**
 * A back split at its answer line: what's above it, and what's below it with the elements still
 * open at the line opened again (a line nested in a `<div>` keeps the answer in that `<div>`).
 */
export function splitAtAnswerLine(back: string): { aboveLine: string | null; answer: string } {
  const line = ANSWER_LINE.exec(back)
  if (!line) return { aboveLine: null, answer: back }
  const above = back.slice(0, line.index)
  const open: { name: string; tag: string }[] = []
  const markup = above.replace(/<!--[\s\S]*?-->/g, '')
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

/** A card's faces, as parts (`RenderedCard`). */
export function renderCard(input: {
  noteType: Pick<NoteTypeSnapshot, 'name' | 'kind' | 'fields' | 'templates'>
  values: Readonly<Record<string, string>>
  slot: string
  tags: readonly string[]
  /** Full deck path, `A::B`. */
  deckPath: string
  flag: FlagColor | null
  /**
   * Renders a field's value as its format says before the templates use it (an interface's
   * Markdown renderer); values go in as they are without it.
   */
  renderField?: (value: string, format: FieldFormat) => string
}): RenderedCard {
  const found = templateOf(input.noteType, input.slot)
  if (!found) return { question: '', back: '', aboveLine: null, answer: '', clozes: [], media: [] }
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
  const base = { fields, special, ...(found.cloze ? { cloze: found.cloze } : {}) }
  const question = renderTemplate(found.template.front, { ...base, side: 'front' }).html
  const back = renderTemplate(found.template.back, { ...base, side: 'back', frontSide: question })
  return {
    question,
    back: back.html,
    ...splitAtAnswerLine(back.html),
    clozes: back.clozes,
    media: [...mediaNamesIn(`${question}\n${back.html}`)],
  }
}

/** Characters Anki's template syntax gives meaning to, refused in field names. */
export const FIELD_NAME = /^[^:{}"#^/\s][^:{}"]*$/

/** Why a field name can't be used, or null: syntax characters, or a special field's name. */
export function fieldNameProblem(name: string): string | null {
  if (!FIELD_NAME.test(name)) return 'A field name can’t start with #, ^, / or contain :, {, } or "'
  const special = [...SPECIAL_FIELDS].find((s) => s.toLowerCase() === name.toLowerCase())
  return special ? `"${special}" is a special field templates fill in themselves` : null
}

/** The first name that repeats (case-insensitive). */
const repeated = (names: string[]) =>
  names.find((name, i) => names.findIndex((n) => n.toLowerCase() === name.toLowerCase()) !== i)

/** Why a note type can't work, or null (fields, templates and kind checked together). */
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
  // Templates name fields exactly, as rendering looks them up.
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
