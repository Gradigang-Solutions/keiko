import { decodeHTML } from 'entities'

const BLOCK_END =
  /<\/(p|div|li|h[1-6]|tr|td|th|details|summary|ul|ol|table|section|blockquote|pre)\s*>/gi

const closingTag = (tag: string) => new RegExp(`</${tag}\\s*>`, 'gi')
const HIDDEN = Object.fromEntries(
  ['script', 'style', 'template', 'head'].map((tag) => [tag, closingTag(tag)]),
)

function between(
  text: string,
  opening: RegExp,
  closings: Readonly<Record<string, RegExp>>,
  keep: (inside: string) => string = () => '',
): string {
  const next = new Map<string, RegExpExecArray | null>()
  let out = ''
  let last = 0
  opening.lastIndex = 0
  for (let open = opening.exec(text); open; open = opening.exec(text)) {
    const tag = (open[1] ?? '').toLowerCase()
    let close = next.get(tag)
    if (close === undefined || (close && close.index < opening.lastIndex)) {
      const closing = closings[tag]!
      closing.lastIndex = opening.lastIndex
      close = closing.exec(text)
      next.set(tag, close)
    }
    if (!close) continue
    out += text.slice(last, open.index) + keep(text.slice(opening.lastIndex, close.index))
    last = opening.lastIndex = close.index + close[0].length
  }
  return out + text.slice(last)
}

export const withoutComments = (html: string) => between(html, /<!--/g, { '': /-->/g })

function readable(html: string): string {
  let text = withoutComments(html)
  text = between(text, /<(script|style|template|head)\b/gi, HIDDEN)
  text = between(text, /<rp\b/gi, { '': closingTag('rp') })
  return between(text, /<rt\b[^>]*>/gi, { '': closingTag('rt') }, (inside) => `(${inside})`)
}

export function plainText(html: string): string {
  const end = html.lastIndexOf('>') + 1
  const read = readable(html.slice(0, end))
  const tags = read.lastIndexOf('>') + 1
  const text = read
    .slice(0, tags)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(BLOCK_END, '\n')
    .replace(/<li\b[^>]*>/gi, '- ')
    .replace(/<[^>]*>/g, '')
  return decodeHTML(text + read.slice(tags) + html.slice(end))
    .split('\n')
    .map((line) => line.replace(/[ \t\f\v ]+/g, ' ').trim())
    .filter(Boolean)
    .join('\n')
}

export const plainLine = (html: string): string => plainText(html).replaceAll('\n', ' ')
