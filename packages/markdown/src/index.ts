/**
 * Rendering what users and imports write: Markdown (GFM, with `$…$` / `$$…$$` math), HTML (an
 * Anki field, a whole card face) and the two together, always to safe HTML. Framework-free, so
 * every place that shows written content (the review card, the editor's preview, topic notes, AI
 * answers; web and mobile) renders it the same way.
 *
 * Two steps: `markdownToHtml` turns Markdown into HTML as written (raw HTML kept, math left as
 * math elements), and `renderHtml` makes any HTML safe and finishes it (sanitising, then math
 * with KaTeX, media, sounds, hints). `renderMarkdown` is both. A card renders its Markdown fields
 * with `markdownToHtml`, fills its templates, then makes the whole face safe with `renderHtml`.
 */
import { plainText } from '@keiko/core'
import type { Element, ElementContent, Root, Text } from 'hast'
import { themedPaint, themedStyle } from './colors.ts'
import { defaultSchema, type Schema } from 'hast-util-sanitize'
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
  /**
   * Where a media file named in the content (`<img src="cell.png">`, `[sound:word.mp3]`) is
   * served from; null when the device doesn't have it, which shows a placeholder instead. Without
   * it, every named file counts as missing. Web addresses (`https:`) are kept as they are.
   */
  media?: (name: string) => string | null
  /** The name of a sound's play button, in the interface's language. */
  playLabel?: string
  /**
   * How the content's colours meet the theme (`themeColors` in `colors.ts`), as its note type
   * chooses (`NoteTypeColors`): a white background and black text left out for its own (`paper`),
   * other text kept readable on it (`text`), pictures marked for the app to fit to the dark theme
   * (`drawings`). Each on unless false.
   */
  colors?: { paper?: boolean; text?: boolean; drawings?: boolean }
}

const markdown = unified()
  .use(remarkParse)
  .use(remarkGfm)
  .use(remarkMath)
  .use(remarkRehype, { allowDangerousHtml: true })
  .use(rehypeStringify, { allowDangerousHtml: true })

/**
 * Markdown to HTML as written: raw HTML kept, math left for `renderHtml`. Not safe to show on its
 * own; it's for content that `renderHtml` finishes (a card's fields, before its templates).
 */
export function markdownToHtml(source: string): string {
  if (source.trim() === '') return ''
  return String(markdown.processSync(source))
}

/**
 * Markdown as Anki shows a field: HTML, its math in MathJax's delimiters (`\(…\)`, `\[…\]`),
 * which Anki renders. For export.
 */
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

/** A card field's value as HTML, by its format: what `renderCard`'s `renderField` takes. */
export function fieldToHtml(value: string, format: 'markdown' | 'html'): string {
  return format === 'markdown' ? markdownToHtml(value) : value
}

/** Markdown that reads the same as text: no syntax, entity or HTML, on one line. */
const PLAIN_MARKDOWN = /^[^\\`*_~<>&[\]#$|!\n]*$/
/** …unless it starts a list, a quote or a heading. */
const BLOCK_START = /^\s*([-+]|\d+[.)])(\s|$)/

/**
 * A card field's value as HTML to read as text, not to show: Markdown rendered with its math left
 * as written (`$x^2$`, `$$…$$`), HTML as it is. What `renderCard`'s `renderField` takes for the
 * faces lists, search and the AI read (`plainText` of them), never for Review's.
 */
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

/**
 * A card field's value as the text a reader sees: its Markdown or HTML rendered and read as text
 * (`plainText`), math as written. The one plain text of a field: search, sorting, lists, the AI.
 */
export function fieldText(value: string, format: 'markdown' | 'html'): string {
  return plainText(fieldToTextHtml(value, format))
}

/** HTML from anywhere (an import, a card face) as safe HTML, its math, media and hints drawn. */
export function renderHtml(html: string, options: RenderOptions = {}): string {
  return String(finishing(options).processSync(html))
}

/** Markdown as safe HTML: `markdownToHtml`, then `renderHtml`. */
export function renderMarkdown(source: string, options: RenderOptions = {}): string {
  return renderHtml(markdownToHtml(source), options)
}

export { themeColors, type ColorDeclarations, type ColorFit } from './colors.ts'

const MATH_CLASSES = ['language-math', 'math-inline', 'math-display']

/** A drawing's elements (a pitch accent graph, a diagram): shapes and text, nothing that runs or loads. */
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

/** Their geometry and paint (as hast names them), with `style` and `class` as everywhere. */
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

/**
 * What HTML may hold: GitHub's rules, with what notes are written in (inline styles, classes,
 * `<font>`, ruby, underline), the elements card templates make, and drawings in SVG (shapes and
 * text only: no scripts, links, embedded pages, images or animations in them). Scripts, styles,
 * frames, forms and event handlers never pass.
 */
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

/** `renderHtml`'s steps, for these options. */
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

/** Text outside code and math, where written syntax means something. */
function eachText(tree: Root, fn: (node: Text, parent: Element | Root, index: number) => void) {
  visitParents(tree, (node, ancestors) => {
    if (node.type === 'element' && ['code', 'pre', 'math', 'svg'].includes(node.tagName))
      return SKIP
    if (node.type !== 'text') return
    const parent = ancestors.at(-1) as Element | Root | undefined
    if (parent) fn(node, parent, parent.children.indexOf(node))
  })
}

/** Splits text nodes at `pattern`'s matches, each replaced by `make(match)`. */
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

/** Anki's math delimiters, `\(…\)` and `\[…\]`, as math elements (Markdown fields use `$`). */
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

/** Anki's `[sound:file.mp3]` as a sound element, drawn once its file is resolved. */
function sounds() {
  return (tree: Root) => {
    replaceIn(tree, /\[sound:([^\]]+)\]/, (match) =>
      element('keiko-sound', { dataName: match[1]!.trim() }),
    )
  }
}

/** A file named by the content, not a web address. */
const isMediaName = (src: string) => !/^[a-z][a-z0-9+.-]*:|^\/\//i.test(src)

/**
 * The file an image's `src` names: decoded (`my%20cell.png`), or as written when it doesn't decode
 * (`50%_off.png`, a name Anki keeps as it is).
 */
function fileName(src: string): string {
  try {
    return decodeURIComponent(src)
  } catch {
    return src
  }
}

/** A placeholder for a media file the device doesn't have. */
const missing = (name: string, kind: 'image' | 'sound' | 'video') =>
  element('span', { className: ['keiko-media-missing'], dataKind: kind, title: name })

/**
 * After sanitising, the elements Keiko draws: colours fit to the theme (`colors.ts`), media
 * resolved (or a placeholder), sounds as a play button by a hidden audio element (the app plays
 * it), hints as a disclosure, links opening elsewhere, template elements not drawn yet unwrapped.
 */
function drawn(options: RenderOptions) {
  return (tree: Root) => {
    // Made when applied, deepest first: a replacement takes its element's children as edited.
    const edits: { parent: Element | Root; index: number; make: () => ElementContent[] }[] = []
    visitParents(tree, 'element', (node, ancestors) => {
      const parent = ancestors.at(-1) as Element | Root | undefined
      if (!parent) return
      const index = parent.children.indexOf(node)
      const replace = (make: () => ElementContent[]) => edits.push({ parent, index, make })
      // Colours fit to the theme (a white background and black text leave way for its own, other
      // text stays readable on it), a `<font color>` with them.
      const style = node.properties['style']
      const fontColor = node.tagName === 'font' ? node.properties['color'] : undefined
      const fit = { paper: options.colors?.paper !== false, text: options.colors?.text !== false }
      // A drawing's paint too: black lines follow the theme's ink, white fills its paper.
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
        // A picture the app may fit to the theme too (a drawing on white, lightened on dark).
        if (options.colors?.drawings !== false) node.properties['dataFit'] = ''
        const src = String(node.properties['src'] ?? '')
        if (!isMediaName(src)) return
        const url = options.media?.(fileName(src)) ?? null
        if (url) node.properties['src'] = url
        else replace(() => [missing(src, 'image')])
      } else if (node.tagName === 'video') {
        // A pasted video: resolved as an image is.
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
        // Read aloud by a voice: not yet; its text shows.
        replace(() => node.children)
      } else if (node.tagName === 'keiko-type') {
        // A type-in answer box: not yet.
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
