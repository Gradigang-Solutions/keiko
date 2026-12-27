import { plainText } from '@keiko/core'
import type { Element, ElementContent, Root, Text } from 'hast'
import { themedPaint, themedStyle } from './colors.ts'
import { defaultSchema, sanitize, type Schema } from 'hast-util-sanitize'
// oxlint-disable-next-line import/no-unassigned-import -- mhchem registers \ce on KaTeX when loaded
import 'katex/contrib/mhchem'
import rehypeKatex from 'rehype-katex'
import rehypeParse from 'rehype-parse'
import rehypeSanitize from 'rehype-sanitize'
import rehypeStringify from 'rehype-stringify'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'
import remarkParse from 'remark-parse'
import remarkRehype from 'remark-rehype'
import { unified } from 'unified'
import { SKIP, visitParents } from 'unist-util-visit-parents'

export interface RenderOptions {
  /** Null when the device lacks the file (a placeholder shows); web addresses are kept. */
  media?: (name: string) => string | null
  playLabel?: string
  /** The note type's colour handling (`NoteTypeColors`); each on unless false. */
  colors?: { paper?: boolean; text?: boolean; drawings?: boolean }
}

const markdown = unified()
  .use(remarkParse)
  .use(remarkGfm)
  .use(remarkMath)
  .use(remarkRehype, { allowDangerousHtml: true })
  .use(rehypeStringify, { allowDangerousHtml: true })

/** Not safe to show on its own: `renderHtml` finishes it. */
function markdownToHtml(source: string): string {
  if (source.trim() === '') return ''
  return String(markdown.processSync(source))
}

/** Math in MathJax's delimiters (`\(…\)`, `\[…\]`), which Anki renders. */
export function markdownToAnki(source: string): string {
  return markdownToHtml(source)
    .replace(
      /<pre><code class="language-math math-display">([\s\S]*?)<\/code><\/pre>/g,
      (_, math: string) => `\\[${math}\\]`,
    )
    .replace(
      /<code class="language-math math-inline">([\s\S]*?)<\/code>/g,
      (_, math: string) => `\\(${math}\\)`,
    )
}

export function fieldToHtml(value: string, format: 'markdown' | 'html'): string {
  return format === 'markdown' ? inlined(markdownToHtml(value), value) : value
}

function inlined(html: string, source: string): string {
  const only = /^<p>((?:(?!<\/?p[\s>])[\s\S])*)<\/p>\s*$/.exec(html)
  return only && !/<p[\s>]/i.test(source) ? only[1]! : html
}

const PLAIN_MARKDOWN = /^[^\\`*_~<>&[\]#$|!\n]*$/
const BLOCK_START = /^\s*([-+]|\d+[.)])(\s|$)/

/** Math left as written: for reading as text (lists, search, the AI), never for showing. */
export function fieldToTextHtml(value: string, format: 'markdown' | 'html'): string {
  if (format === 'html') return value
  if (PLAIN_MARKDOWN.test(value) && !BLOCK_START.test(value)) return value
  return markdownToHtml(value)
    .replace(
      /<pre><code class="language-math math-display">([\s\S]*?)<\/code><\/pre>/g,
      (_, math: string) => `<p>$$${math}$$</p>`,
    )
    .replace(
      /<code class="language-math math-inline">([\s\S]*?)<\/code>/g,
      (_, math: string) => `$${math}$`,
    )
}

/** The one plain text of a field: search, sorting, lists, the AI. */
export function fieldText(value: string, format: 'markdown' | 'html'): string {
  return plainText(fieldToTextHtml(value, format))
}

declare const sanitized: unique symbol

export type SafeHtml = string & { readonly [sanitized]: true }

export function renderHtml(html: string, options: RenderOptions = {}): SafeHtml {
  return String(finishing(options).processSync(html)) as SafeHtml
}

export function renderMarkdown(source: string, options: RenderOptions = {}): SafeHtml {
  return renderHtml(markdownToHtml(source), options)
}

export { themeColors, type ColorFit } from './colors.ts'

const MATH_CLASSES = ['language-math', 'math-inline', 'math-display']

const svgTags = [
  'svg',
  'g',
  'path',
  'circle',
  'ellipse',
  'line',
  'rect',
  'polyline',
  'polygon',
  'text',
  'tspan',
]

const svgAttributes = [
  'viewBox',
  'preserveAspectRatio',
  'width',
  'height',
  'transform',
  'd',
  'cx',
  'cy',
  'r',
  'rx',
  'ry',
  'x',
  'y',
  'x1',
  'y1',
  'x2',
  'y2',
  'dx',
  'dy',
  'points',
  'fill',
  'fillOpacity',
  'fillRule',
  'stroke',
  'strokeWidth',
  'strokeOpacity',
  'strokeLinecap',
  'strokeLinejoin',
  'strokeDasharray',
  'opacity',
  'textAnchor',
  'dominantBaseline',
  'fontSize',
  'fontFamily',
  'fontWeight',
]

// Scripts, styles, frames, forms and event handlers never pass; SVG is shapes and text only.
const schema: Schema = {
  ...defaultSchema,
  tagNames: [
    ...(defaultSchema.tagNames ?? []),
    'font',
    'u',
    'mark',
    'small',
    'center',
    'span',
    'ruby',
    'rt',
    'rp',
    'keiko-type',
    'keiko-tts',
    'keiko-hint',
    'keiko-sound',
    'video',
    ...svgTags,
  ],
  strip: ['script', 'style'],
  attributes: {
    ...defaultSchema.attributes,
    '*': [...(defaultSchema.attributes?.['*'] ?? []), 'className', 'style', 'dir', 'lang'],
    code: [['className', ...MATH_CLASSES, /^language-./]],
    font: ['color', 'size', 'face'],
    img: [...(defaultSchema.attributes?.['img'] ?? []), 'width', 'height'],
    video: ['src', 'controls', 'loop', 'muted', 'playsInline', 'width', 'height'],
    'keiko-hint': ['label'],
    'keiko-sound': ['dataName'],
    ...Object.fromEntries(svgTags.map((tag) => [tag, svgAttributes])),
  },
}

const anywhere: Schema = { ...schema, ancestors: {} }
const HARMLESS = /^(?:xmlns.*|target|rel)$/i

const parsing = unified().use(rehypeParse, { fragment: true })

function elementsOf(tree: Root): Element[] {
  const found: Element[] = []
  visitParents(tree, 'element', (node) => void found.push(node))
  return found
}

export function removedFrom(html: string): { tags: string[]; attributes: string[]; ids: string[] } {
  const elements = elementsOf(parsing.parse(html))
  const allowed = new Set(schema.tagNames)
  const tags = new Set<string>()
  const attributes = new Set<string>()
  const ids = new Set<string>()
  const written = new Set(html.toLowerCase().match(/[a-z_][a-z0-9_:.-]*/g))
  for (const node of elements) {
    if (node.tagName.startsWith('keiko-')) continue
    if (!allowed.has(node.tagName)) {
      tags.add(node.tagName)
      continue
    }
    const alone = { type: 'root', children: [{ ...node, children: [] }] } satisfies Root
    const [kept] = elementsOf(sanitize(alone, anywhere) as Root)
    for (const [name, value] of Object.entries(node.properties)) {
      if (name === 'id') {
        if (node.tagName !== 'hr' || value !== 'answer') ids.add(String(value))
      } else if (kept && !(name in kept.properties) && !HARMLESS.test(name)) {
        const dashed = name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)
        attributes.add(written.has(dashed) ? dashed : name.toLowerCase())
      }
    }
  }
  return { tags: [...tags].toSorted(), attributes: [...attributes].toSorted(), ids: [...ids] }
}

function finishing(options: RenderOptions) {
  return unified()
    .use(rehypeParse, { fragment: true })
    .use(texDelimiters)
    .use(sounds)
    .use(rehypeSanitize, schema)
    .use(drawn, options)
    .use(rehypeKatex, { strict: 'ignore', output: 'htmlAndMathml' })
    .use(rehypeStringify)
}

const element = (
  tagName: string,
  properties: Element['properties'],
  children: ElementContent[] = [],
): Element => ({ type: 'element', tagName, properties, children })

const text = (value: string): Text => ({ type: 'text', value })

/** Skips code and math. */
function eachText(tree: Root, fn: (node: Text, parent: Element | Root, index: number) => void) {
  visitParents(tree, (node, ancestors) => {
    if (node.type === 'element' && ['code', 'pre', 'math', 'svg'].includes(node.tagName))
      return SKIP
    if (node.type !== 'text') return
    const parent = ancestors.at(-1) as Element | Root | undefined
    if (parent) fn(node, parent, parent.children.indexOf(node))
  })
}

function replaceIn(tree: Root, pattern: RegExp, make: (match: RegExpExecArray) => ElementContent) {
  const edits: { parent: Element | Root; index: number; parts: ElementContent[] }[] = []
  eachText(tree, (node, parent, index) => {
    const parts: ElementContent[] = []
    let last = 0
    for (const match of node.value.matchAll(new RegExp(pattern, 'g'))) {
      if (match.index > last) parts.push(text(node.value.slice(last, match.index)))
      parts.push(make(match as RegExpExecArray))
      last = match.index + match[0].length
    }
    if (parts.length === 0) return
    if (last < node.value.length) parts.push(text(node.value.slice(last)))
    edits.push({ parent, index, parts })
  })
  // Last first, so earlier indexes stay right.
  for (const { parent, index, parts } of edits.toReversed()) {
    parent.children.splice(index, 1, ...(parts as Element['children']))
  }
}

function texDelimiters() {
  return (tree: Root) => {
    replaceIn(tree, /\\\(([\s\S]+?)\\\)|\\\[([\s\S]+?)\\\]/, (match) => {
      const display = match[2] !== undefined
      const math = element(
        'code',
        { className: ['language-math', display ? 'math-display' : 'math-inline'] },
        [text(match[1] ?? match[2] ?? '')],
      )
      return display ? element('pre', {}, [math]) : math
    })
  }
}

function sounds() {
  return (tree: Root) => {
    replaceIn(tree, /\[sound:([^\]]+)\]/, (match) =>
      element('keiko-sound', { dataName: match[1]!.trim() }),
    )
  }
}

const isMediaName = (src: string) => !/^[a-z][a-z0-9+.-]*:|^\/\//i.test(src)

// Anki keeps a name that doesn't decode (`50%_off.png`) as written.
function fileName(src: string): string {
  try {
    return decodeURIComponent(src)
  } catch {
    return src
  }
}

const missing = (name: string, kind: 'image' | 'sound' | 'video') =>
  element('span', { className: ['keiko-media-missing'], dataKind: kind, title: name })

function drawn(options: RenderOptions) {
  return (tree: Root) => {
    // Made when applied, deepest first: a replacement takes its children as edited.
    const edits: { parent: Element | Root; index: number; make: () => ElementContent[] }[] = []
    visitParents(tree, 'element', (node, ancestors) => {
      const parent = ancestors.at(-1) as Element | Root | undefined
      if (!parent) return
      const index = parent.children.indexOf(node)
      const replace = (make: () => ElementContent[]) => edits.push({ parent, index, make })
      const style = node.properties['style']
      const fontColor = node.tagName === 'font' ? node.properties['color'] : undefined
      const fit = { paper: options.colors?.paper !== false, text: options.colors?.text !== false }
      const drawing = svgTags.includes(node.tagName)
      if (drawing && (fit.paper || fit.text))
        for (const paint of ['fill', 'stroke'] as const) {
          const value = node.properties[paint]
          if (typeof value === 'string') node.properties[paint] = themedPaint(value, fit)
        }
      if ((fit.paper || fit.text) && (typeof style === 'string' || fontColor)) {
        const themed = themedStyle(
          typeof style === 'string' ? style : '',
          fontColor ? String(fontColor) : undefined,
          fit,
          drawing,
        )
        delete node.properties['color']
        if (themed) node.properties['style'] = themed
        else delete node.properties['style']
      }
      if (node.tagName === 'img') {
        if (options.colors?.drawings !== false) node.properties['dataFit'] = ''
        const src = String(node.properties['src'] ?? '')
        if (!isMediaName(src)) return
        const url = options.media?.(fileName(src)) ?? null
        if (url) node.properties['src'] = url
        else replace(() => [missing(src, 'image')])
      } else if (node.tagName === 'video') {
        const src = String(node.properties['src'] ?? '')
        if (!isMediaName(src)) return
        const url = options.media?.(fileName(src)) ?? null
        if (url) node.properties['src'] = url
        else replace(() => [missing(src, 'video')])
      } else if (node.tagName === 'keiko-sound') {
        const name = String(node.properties['dataName'] ?? '')
        const url = options.media?.(name) ?? null
        replace(() => [
          url
            ? element('span', { className: ['keiko-sound'] }, [
                element('button', {
                  type: 'button',
                  className: ['keiko-sound-play'],
                  ariaLabel: options.playLabel ?? 'Play',
                }),
                element('audio', { preload: 'none', src: url }),
              ])
            : missing(name, 'sound'),
        ])
      } else if (node.tagName === 'keiko-hint') {
        const label = String(node.properties['label'] ?? '')
        replace(() => [
          element('details', { className: ['keiko-hint'] }, [
            element('summary', {}, [text(label)]),
            ...node.children,
          ]),
        ])
      } else if (node.tagName === 'keiko-tts') {
        // TODO: read aloud; its text shows meanwhile.
        replace(() => node.children)
      } else if (node.tagName === 'keiko-type') {
        // TODO: type-in answer box.
        replace(() => [])
      } else if (node.tagName === 'a') {
        node.properties['target'] = '_blank'
        node.properties['rel'] = ['noopener', 'noreferrer']
      }
    })
    for (const { parent, index, make } of edits.toReversed()) {
      parent.children.splice(index, 1, ...(make() as Element['children']))
    }
  }
}
export { firstPlainLine } from './plain.ts'
