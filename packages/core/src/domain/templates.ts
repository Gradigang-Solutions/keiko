/**
 * Card templates, in Anki's template language (import.md §2): `{{Field}}` replacements with
 * filters (`{{text:cloze:Text}}`, applied right to left), conditional sections
 * (`{{#Field}}…{{/Field}}`, `{{^Field}}…{{/Field}}`), `{{FrontSide}}` and the special fields.
 * Pure: rendering produces HTML text; fields' own Markdown is rendered by `packages/markdown`.
 */

type Node =
  | { kind: 'text'; text: string }
  | { kind: 'field'; name: string; filters: string[] }
  | { kind: 'section'; name: string; inverted: boolean; children: Node[] }

const TAG = /\{\{([^{}]*)\}\}/g

/** Parses a template. An unclosed or stray section tag is kept as text, as Anki shows it. */
export function parseTemplate(template: string): Node[] {
  const root: Node[] = []
  const stack: { name: string; inverted: boolean; children: Node[]; raw: string }[] = []
  const current = () => stack.at(-1)?.children ?? root
  let last = 0
  for (const match of template.matchAll(TAG)) {
    if (match.index > last)
      current().push({ kind: 'text', text: template.slice(last, match.index) })
    last = match.index + match[0].length
    const inner = match[1]!.trim()
    if (inner.startsWith('#') || inner.startsWith('^')) {
      stack.push({
        name: inner.slice(1).trim(),
        inverted: inner[0] === '^',
        children: [],
        raw: match[0],
      })
    } else if (inner.startsWith('/')) {
      const name = inner.slice(1).trim()
      const open = stack.at(-1)
      if (open && open.name === name) {
        stack.pop()
        current().push({ kind: 'section', name, inverted: open.inverted, children: open.children })
      } else {
        current().push({ kind: 'text', text: match[0] })
      }
    } else if (inner.startsWith('!')) {
      // A comment.
    } else {
      const parts = inner.split(':')
      // `tts en_US voices=…:Field`: everything before the last colon is the filter chain.
      const name = parts.pop()!.trim()
      current().push({ kind: 'field', name, filters: parts.map((part) => part.trim()) })
    }
  }
  if (last < template.length) current().push({ kind: 'text', text: template.slice(last) })
  // Sections never closed: their opening tag and content stay as text.
  while (stack.length > 0) {
    const open = stack.pop()!
    current().push({ kind: 'text', text: open.raw }, ...open.children)
  }
  return root
}

/** The names of the fields a template refers to (outside the special fields). */
export function templateFieldNames(template: string): string[] {
  const names = new Set<string>()
  const visit = (nodes: Node[]) => {
    for (const node of nodes) {
      if (node.kind === 'section') {
        if (!SPECIAL.has(node.name)) names.add(node.name)
        visit(node.children)
      } else if (node.kind === 'field' && !SPECIAL.has(node.name)) names.add(node.name)
    }
  }
  visit(parseTemplate(template))
  return [...names]
}

/** Fields a template passes through the cloze filter: where its cloze deletions are. */
export function clozeFieldNames(template: string): string[] {
  const names = new Set<string>()
  const visit = (nodes: Node[]) => {
    for (const node of nodes) {
      if (node.kind === 'section') visit(node.children)
      else if (
        node.kind === 'field' &&
        node.filters.some((f) => f === 'cloze' || f === 'cloze-only')
      )
        names.add(node.name)
    }
  }
  visit(parseTemplate(template))
  return [...names]
}

/** Renames a field everywhere a template refers to it (replacements and sections). */
export function renameTemplateField(template: string, from: string, to: string): string {
  return template.replace(TAG, (tag: string, inner: string) => {
    const trimmed = inner.trim()
    const sigil = /^[#^/]/.test(trimmed) ? trimmed[0] : ''
    const body = sigil ? trimmed.slice(1).trim() : trimmed
    const parts = body.split(':')
    if (parts.at(-1)!.trim() !== from) return tag
    parts[parts.length - 1] = to
    return `{{${sigil}${parts.join(':')}}}`
  })
}

/** Names templates give their own values to: a field can't take one of them. */
export const SPECIAL_FIELDS: ReadonlySet<string> = new Set([
  'FrontSide',
  'Tags',
  'Type',
  'Deck',
  'Subdeck',
  'Card',
  'CardFlag',
])
const SPECIAL = SPECIAL_FIELDS

export interface RenderContext {
  /** Field values by field name. */
  fields: Readonly<Record<string, string>>
  /** Values of the special fields (`Tags`, `Deck`, `Card`…). */
  special?: Readonly<Record<string, string>>
  /** The rendered front, for `{{FrontSide}}` on the back. */
  frontSide?: string
  /** The cloze number this card asks about, for cloze note types. */
  cloze?: number
  side: 'front' | 'back'
}

export interface Rendered {
  html: string
  /** Whether a non-empty field made it into the output: Anki creates a card only then. */
  usesContent: boolean
  /**
   * On the back, the content of each deletion this card asks about (its cloze number), in order,
   * as the cloze filter reveals it: the cloze's answer, as data.
   */
  clozes: string[]
}

/** A field counts as empty when it holds only whitespace and empty markup. */
export function isEmptyField(value: string): boolean {
  return value.replace(/<br\s*\/?>|<\/?div>|&nbsp;|\s/gi, '') === ''
}

export function renderTemplate(template: string, context: RenderContext): Rendered {
  let usesContent = false
  const clozes: string[] = []
  const valueOf = (name: string): string | undefined => {
    if (name === 'FrontSide') return context.frontSide ?? ''
    if (SPECIAL.has(name)) return context.special?.[name] ?? ''
    return context.fields[name]
  }
  const render = (nodes: Node[]): string => {
    let html = ''
    for (const node of nodes) {
      if (node.kind === 'text') html += node.text
      else if (node.kind === 'section') {
        const value = valueOf(node.name) ?? ''
        if (isEmptyField(value) === node.inverted) html += render(node.children)
      } else {
        const value = valueOf(node.name)
        if (value === undefined) {
          html += `{unknown field ${node.name}}`
          continue
        }
        const output = applyFilters(value, node.filters, node.name, context, clozes)
        if (!SPECIAL.has(node.name) && !isEmptyField(output)) usesContent = true
        html += output
      }
    }
    return html
  }
  return { html: render(parseTemplate(template)), usesContent, clozes }
}

function applyFilters(
  value: string,
  filters: readonly string[],
  field: string,
  context: RenderContext,
  clozes: string[],
) {
  // Written left to right, applied right to left: `{{text:cloze:Text}}` is cloze, then text.
  let out = value
  for (const filter of filters.toReversed()) {
    if (filter === 'text') out = stripHtml(out)
    else if (filter === 'cloze') out = renderCloze(out, context.cloze ?? 1, context.side, clozes)
    else if (filter === 'cloze-only') out = clozeOnly(out, context.cloze ?? 1)
    else if (filter === 'hint') out = hint(out, field)
    else if (filter === 'furigana') out = furigana(out, 'both')
    else if (filter === 'kanji') out = furigana(out, 'kanji')
    else if (filter === 'kana') out = furigana(out, 'kana')
    else if (filter === 'type' || filter.startsWith('type-')) {
      // A type-in answer box; the interface draws it and compares the answer.
      out = `<keiko-type field="${escapeAttribute(field)}"></keiko-type>`
    } else if (filter.startsWith('tts')) {
      const options = filter.slice(3).trim()
      out = `<keiko-tts options="${escapeAttribute(options)}">${out}</keiko-tts>`
    }
    // Unknown filters (add-ons) leave the text as it is.
  }
  return out
}

/**
 * The `text:` filter, as Anki's: tags dropped, a few entities read. Rendering only: text to read
 * comes from `plainText` (a face) or `fieldText` in `packages/markdown` (a field).
 */
export function stripHtml(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
}

const escapeAttribute = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')

function hint(value: string, field: string): string {
  if (isEmptyField(value)) return ''
  return `<keiko-hint label="${escapeAttribute(field)}">${value}</keiko-hint>`
}

function furigana(value: string, keep: 'both' | 'kanji' | 'kana'): string {
  return value.replace(/ ?([^ >[]+?)\[(.+?)\]/g, (_match, base: string, reading: string) =>
    keep === 'kanji' ? base : keep === 'kana' ? reading : `<ruby>${base}<rt>${reading}</rt></ruby>`,
  )
}

/** A deletion: the cards it's hidden on (`{{c1,2::…}}` is on both, as in Anki). */
type Cloze = { numbers: number[]; children: (string | Cloze)[]; hint: string | null }

const CLOZE_OPEN = /\{\{c(\d+(?:,\d+)*)::/iy

/**
 * Parses cloze deletions (`{{c1::text::hint}}`, `{{c1,2::…}}` on several cards, nested ones
 * included); the rest is text.
 */
function parseClozes(text: string): (string | Cloze)[] {
  const root: (string | Cloze)[] = []
  const stack: { cloze: Cloze; parts: (string | Cloze)[] }[] = []
  const out = () => stack.at(-1)?.parts ?? root
  let buffer = ''
  const flush = () => {
    if (buffer) out().push(buffer)
    buffer = ''
  }
  let i = 0
  while (i < text.length) {
    CLOZE_OPEN.lastIndex = i
    const open = CLOZE_OPEN.exec(text)
    if (open) {
      flush()
      const cloze: Cloze = { numbers: open[1]!.split(',').map(Number), children: [], hint: null }
      stack.push({ cloze, parts: cloze.children })
      i += open[0].length
    } else if (stack.length > 0 && text.startsWith('}}', i)) {
      flush()
      const { cloze } = stack.pop()!
      // A hint is the text after the last top-level `::` of the deletion.
      const last = cloze.children.at(-1)
      if (typeof last === 'string' && last.includes('::')) {
        const at = last.lastIndexOf('::')
        cloze.hint = last.slice(at + 2)
        const kept = last.slice(0, at)
        if (kept) cloze.children[cloze.children.length - 1] = kept
        else cloze.children.pop()
      }
      out().push(cloze)
      i += 2
    } else {
      buffer += text[i]
      i++
    }
  }
  flush()
  // Unclosed deletions stay as written.
  while (stack.length > 0) {
    const { cloze } = stack.pop()!
    out().push(`{{c${cloze.numbers.join(',')}::`, ...cloze.children)
  }
  return root
}

/** The cloze numbers used in a field, ascending (`{{c1::…}}`, `{{C2::…}}`, nested too). */
export function clozeNumbersIn(text: string): number[] {
  const numbers = new Set<number>()
  const visit = (parts: (string | Cloze)[]) => {
    for (const part of parts) {
      if (typeof part === 'string') continue
      for (const number of part.numbers) if (number > 0) numbers.add(number)
      visit(part.children)
    }
  }
  visit(parseClozes(text))
  return [...numbers].toSorted((a, b) => a - b)
}

/** A field's deletions drawn for cloze `active`; on the back, each one's content kept in `found`. */
function renderCloze(
  text: string,
  active: number,
  side: 'front' | 'back',
  found: string[],
): string {
  const render = (parts: (string | Cloze)[]): string =>
    parts
      .map((part) => {
        if (typeof part === 'string') return part
        const inner = render(part.children)
        if (!part.numbers.includes(active)) return inner
        if (side === 'back') {
          found.push(inner)
          return `<span class="cloze">${inner}</span>`
        }
        return `<span class="cloze">[${part.hint ?? '...'}]</span>`
      })
      .join('')
  return render(parseClozes(text))
}

/** A deletion's text, its nested deletions shown. */
const plain = (parts: (string | Cloze)[]): string =>
  parts.map((part) => (typeof part === 'string' ? part : plain(part.children))).join('')

function clozeOnly(text: string, active: number): string {
  const found: string[] = []
  const visit = (parts: (string | Cloze)[]) => {
    for (const part of parts) {
      if (typeof part === 'string') continue
      if (part.numbers.includes(active)) found.push(plain(part.children))
      else visit(part.children)
    }
  }
  visit(parseClozes(text))
  return found.join(', ')
}
