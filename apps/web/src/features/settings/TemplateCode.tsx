import { defaultKeymap, history, historyKeymap, indentLess, insertTab } from '@codemirror/commands'
import { css } from '@codemirror/lang-css'
import { html } from '@codemirror/lang-html'
import {
  HighlightStyle,
  indentOnInput,
  indentRange,
  indentUnit,
  syntaxHighlighting,
} from '@codemirror/language'
import {
  Decoration,
  EditorView,
  keymap,
  lineNumbers,
  MatchDecorator,
  ViewPlugin,
  type DecorationSet,
  type ViewUpdate,
} from '@codemirror/view'
import { tags } from '@lezer/highlight'
import { useImperativeHandle, type Ref } from 'react'
import { codeTheme } from '@/components/code/codeTheme'
import { useCodeMirror } from '@/components/code/useCodeMirror'

const highlight = HighlightStyle.define([
  { tag: [tags.tagName, tags.angleBracket], color: 'var(--deck-teal-ink)' },
  { tag: [tags.attributeName, tags.propertyName], color: 'var(--brown)' },
  { tag: [tags.attributeValue, tags.string], color: 'var(--green)' },
  { tag: [tags.className, tags.definitionKeyword], color: 'var(--deck-teal-ink)' },
  { tag: [tags.number, tags.unit, tags.color], color: 'var(--brown)' },
  { tag: tags.comment, color: 'var(--ink-4)', fontStyle: 'italic' },
])

// Long code scrolls inside the editor, keeping the Save bar and preview in reach.
const theme = codeTheme({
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

const fields = ViewPlugin.fromClass(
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
const tabKeys = keymap.of([
  {
    key: 'Escape',
    run: (view) => {
      view.setTabFocusMode(2000)
      return false
    },
  },
  { key: 'Tab', run: insertTab, shift: indentLess },
])

export interface TemplateCodeHandle {
  insert(text: string): void
  replace(text: string): void
  reindent(): void
}

export function TemplateCode({
  value,
  onChange,
  language,
  label,
  ref,
}: {
  value: string
  onChange: (value: string) => void
  language: 'html' | 'css'
  label: string
  ref?: Ref<TemplateCodeHandle>
}) {
  const { parent, view } = useCodeMirror({
    value,
    onChange,
    deps: [language],
    undoOutside: true,
    extensions: () => [
      history(),
      tabKeys,
      keymap.of([...defaultKeymap, ...historyKeymap]),
      indentUnit.of('\t'),
      indentOnInput(),
      language === 'css' ? css() : html(),
      syntaxHighlighting(highlight),
      fields,
      lineNumbers(),
      EditorView.lineWrapping,
      EditorView.contentAttributes.of({ 'aria-label': label, dir: 'ltr' }),
      theme,
    ],
  })

  useImperativeHandle(ref, () => ({
    insert(text) {
      const editor = view.current
      if (!editor) return
      const { from, to } = editor.state.selection.main
      editor.dispatch({
        changes: { from, to, insert: text },
        selection: { anchor: from + text.length },
      })
      editor.focus()
    },
    replace(text) {
      const editor = view.current
      if (!editor || editor.state.doc.toString() === text) return
      editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: text } })
    },
    reindent() {
      const editor = view.current
      if (!editor) return
      const changes = indentRange(editor.state, 0, editor.state.doc.length)
      if (!changes.empty) editor.dispatch({ changes })
    },
  }))

  return <div ref={parent} dir="ltr" className="bg-pane/60" />
}
