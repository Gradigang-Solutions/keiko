import { indentLess, insertTab } from '@codemirror/commands'
import { HighlightStyle } from '@codemirror/language'
import {
  Decoration,
  EditorView,
  keymap,
  MatchDecorator,
  ViewPlugin,
  type DecorationSet,
  type ViewUpdate,
} from '@codemirror/view'
import { tags } from '@lezer/highlight'
import { codeTheme } from '@/components/code/codeTheme'

export const highlight = HighlightStyle.define([
  { tag: [tags.tagName, tags.angleBracket], color: 'var(--deck-teal-ink)' },
  { tag: [tags.attributeName, tags.propertyName], color: 'var(--brown)' },
  { tag: [tags.attributeValue, tags.string], color: 'var(--green)' },
  { tag: [tags.className, tags.definitionKeyword], color: 'var(--deck-teal-ink)' },
  { tag: [tags.number, tags.unit, tags.color], color: 'var(--brown)' },
  { tag: tags.comment, color: 'var(--ink-4)', fontStyle: 'italic' },
])

// Long code scrolls inside the editor, keeping the Save bar and preview in reach.
export const theme = codeTheme({
  '&': { fontSize: '12.5px', minHeight: '196px', maxHeight: 'min(480px, 60dvh)' },
  '.cm-scroller': { lineHeight: '1.75', overflow: 'auto' },
  '.cm-content': { padding: '12px 0 14px' },
  '.cm-line': { padding: '0 14px 0 4px' },
  '.cm-gutters': { color: 'var(--muted)', paddingInlineStart: '8px' },
  '.cm-template-field': {
    color: 'var(--accent-text)',
    backgroundColor: 'var(--accent-soft)',
    borderRadius: '4px',
  },
})

export const fields = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet
    matcher = new MatchDecorator({
      regexp: /\{\{[^{}]*\}\}/g,
      decoration: Decoration.mark({ class: 'cm-template-field' }),
    })
    constructor(view: EditorView) {
      this.decorations = this.matcher.createDeco(view)
    }
    update(update: ViewUpdate) {
      this.decorations = this.matcher.updateDeco(update, this.decorations)
    }
  },
  { decorations: (plugin) => plugin.decorations },
)

/** Escape then Tab still leaves the editor (CodeMirror's tab-focus mode, two seconds). */
export const tabKeys = keymap.of([
  {
    key: 'Escape',
    run: (view) => {
      view.setTabFocusMode(2000)
      return false
    },
  },
  { key: 'Tab', run: insertTab, shift: indentLess },
])
