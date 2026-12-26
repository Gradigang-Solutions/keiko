import { plainLine } from './text.ts'

type Node =
  | { kind: 'text'; text: string }
  | { kind: 'field'; name: string; filters: string[] }
  | { kind: 'section'; name: string; inverted: boolean; children: Node[] }

const TAG = /\{\{([^{}]*)\}\}/g

// An unclosed or stray section tag is kept as text, as Anki shows it.
function parseTemplate(template: string): Node[] {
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
    } else {
      const parts = inner.split(':')
      // `tts en_US voices=…:Field`: everything before the last colon is the filter chain.
      const name = parts.pop()!.trim()
      current().push({ kind: 'field', name, filters: parts.map((part) => part.trim()) })
    }
  }
  if (last < template.length) current().push({ kind: 'text', text: template.slice(last) })
  while (stack.length > 0) {
    const open = stack.pop()!
    current().push({ kind: 'text', text: open.raw }, ...open.children)
  }
  return root
}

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
  fields: Readonly<Record<string, string>>
  special?: Readonly<Record<string, string>>
  frontSide?: string
  cloze?: number
  side: 'front' | 'back'
  most?: number
}

export interface Rendered {
  html: string
  cut: boolean
}

function isEmptyField(value: string): boolean {
  return value.replace(/<br\s*\/?>|<\/?div>|&nbsp;|\s/gi, '') === ''
}

function valueIn(context: RenderContext, name: string): string | undefined {
  if (name === 'FrontSide') return context.frontSide ?? ''
  if (SPECIAL.has(name)) return context.special?.[name] ?? ''
  return context.fields[name]
}

export function showsContent(template: string, context: RenderContext): boolean {
  const shows = (nodes: Node[]): boolean =>
    nodes.some((node) => {
      if (node.kind === 'text') return false
      const value = valueIn(context, node.name)
      if (node.kind === 'section')
        return isEmptyField(value ?? '') === node.inverted && shows(node.children)
      if (value === undefined || SPECIAL.has(node.name)) return false
      return !isEmptyField(applyFilters(value, node.filters, node.name, context))
    })
  return shows(parseTemplate(template))
}

export function renderTemplate(template: string, context: RenderContext): Rendered {
  let left = context.most ?? Infinity
  const room = (text: string) => {
    const shown = text.length > left ? text.slice(0, left) : text
    left -= text.length
    return shown
  }
  const render = (nodes: Node[]): string => {
    let html = ''
    for (const node of nodes) {
      if (left <= 0) break
      if (node.kind === 'text') html += room(node.text)
      else if (node.kind === 'section') {
        const value = valueIn(context, node.name) ?? ''
        if (isEmptyField(value) === node.inverted) html += render(node.children)
      } else {
        const value = valueIn(context, node.name)
        if (value === undefined) {
          html += room(`{unknown field ${node.name}}`)
          continue
        }
        left -= value.length * Math.max(0, node.filters.length - 1)
        if (left > 0) html += room(applyFilters(value, node.filters, node.name, context))
      }
    }
    return html
  }
  const html = render(parseTemplate(template))
  return { html, cut: left < 0 }
}

function applyFilters(
  value: string,
  filters: readonly string[],
  field: string,
  context: RenderContext,
) {
  // Written left to right, applied right to left: `{{text:cloze:Text}}` is cloze, then text.
  let out = value
  for (const filter of filters.toReversed()) {
    if (filter === 'text') out = plainLine(out)
    else if (filter === 'cloze') out = renderCloze(out, context.cloze ?? 1, context.side)
    else if (filter === 'cloze-only') out = clozeOnly(out, context.cloze ?? 1)
    else if (filter === 'hint') out = hint(out, field)
    else if (filter === 'furigana') out = furigana(out, 'both')
    else if (filter === 'kanji') out = furigana(out, 'kanji')
    else if (filter === 'kana') out = furigana(out, 'kana')
    else if (filter === 'type' || filter.startsWith('type-')) {
      out = `<keiko-type field="${escapeAttribute(field)}"></keiko-type>`
    } else if (filter.startsWith('tts')) {
      const options = filter.slice(3).trim()
      out = `<keiko-tts options="${escapeAttribute(options)}">${out}</keiko-tts>`
    }
    // Unknown filters (add-ons) leave the text as it is.
  }
  return out
}

const escapeAttribute = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')

function hint(value: string, field: string): string {
  if (isEmptyField(value)) return ''
  return `<keiko-hint label="${escapeAttribute(field)}">${value}</keiko-hint>`
}

function furigana(value: string, keep: 'both' | 'kanji' | 'kana'): string {
  const next = (find: string) => {
    let at = -1
    return (from: number) => {
      if (at !== Infinity && at < from) at = value.indexOf(find, from)
      if (at === -1) at = Infinity
      return at
    }
  }
  const closing = next(']')
  const lineEnds = ['\n', '\r', '\u2028', '\u2029'].map(next)
  let out = ''
  let last = 0
  for (let open = value.indexOf('['); open !== -1; open = value.indexOf('[', open + 1)) {
    if (open < last) continue
    let start = open
    while (start > last && !' >['.includes(value[start - 1]!)) start--
    const close = closing(open + 2)
    if (start === open || close === Infinity || lineEnds.some((end) => end(open + 1) < close))
      continue
    const base = value.slice(start, open)
    const reading = value.slice(open + 1, close)
    out += value.slice(last, start > last && value[start - 1] === ' ' ? start - 1 : start)
    if (keep === 'both') out += `<ruby>${base}<rt>${reading}</rt></ruby>`
    else out += keep === 'kanji' ? base : reading
    last = close + 1
  }
  return out + value.slice(last)
}

type Cloze = { numbers: number[]; children: (string | Cloze)[]; hint: string | null }

const CLOZE_OPEN = /\{\{c(\d+(?:,\d+)*)::/iy

function readClozes(text: string): { parts: (string | Cloze)[]; unclosed: number[] } {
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
  const unclosed = stack.flatMap(({ cloze }) => cloze.numbers)
  while (stack.length > 0) {
    const { cloze } = stack.pop()!
    out().push(`{{c${cloze.numbers.join(',')}::`, ...cloze.children)
  }
  return { parts: root, unclosed }
}

const parseClozes = (text: string) => readClozes(text).parts

export const unclosedClozes = (text: string): number[] =>
  [...new Set(readClozes(text).unclosed)].toSorted((a, b) => a - b)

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

function renderCloze(text: string, active: number, side: 'front' | 'back'): string {
  const render = (parts: (string | Cloze)[]): string =>
    parts
      .map((part) => {
        if (typeof part === 'string') return part
        const inner = render(part.children)
        if (!part.numbers.includes(active)) return inner
        if (side === 'back') return `<span class="cloze">${inner}</span>`
        return `<span class="cloze">[${part.hint ?? '...'}]</span>`
      })
      .join('')
  return render(parseClozes(text))
}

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
