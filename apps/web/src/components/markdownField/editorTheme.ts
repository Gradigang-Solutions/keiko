import { HighlightStyle, syntaxHighlighting } from '@codemirror/language'
import { tags } from '@lezer/highlight'
import { codeTheme } from '../code/codeTheme'

const highlight = HighlightStyle.define([
  { tag: tags.heading, fontWeight: '600', color: 'var(--ink-1)' },
  { tag: tags.strong, fontWeight: '600' },
  { tag: tags.emphasis, fontStyle: 'italic' },
  { tag: [tags.link, tags.url], color: 'var(--accent-text)' },
  { tag: tags.monospace, color: 'var(--brown)' },
  { tag: [tags.processingInstruction, tags.contentSeparator, tags.list], color: 'var(--ink-4)' },
  { tag: [tags.tagName, tags.angleBracket], color: 'var(--ink-4)' },
  { tag: [tags.attributeName], color: 'var(--brown)' },
  { tag: [tags.attributeValue, tags.string], color: 'var(--green)' },
  { tag: tags.quote, color: 'var(--ink-3)' },
])

export const fieldHighlight = syntaxHighlighting(highlight)

export const fieldTheme = codeTheme({
  '&': { fontSize: '13px' },
  '.cm-content': { padding: '9px 0' },
  '.cm-line': { padding: '0 12px' },
  '.cm-gutters': { color: 'var(--ink-4)' },
  '&.cm-one-line .cm-gutters': { display: 'none' },
  '.cm-placeholder': { color: 'var(--ink-4)' },
})
