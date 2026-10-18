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
import { Annotation, EditorState } from '@codemirror/state'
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
import { useEffect, useImperativeHandle, useRef, type Ref } from 'react'

/** HTML in the design system's colours: tags teal, attributes umber, values green. */
const highlight = HighlightStyle.define([
  { tag: [tags.tagName, tags.angleBracket], color: 'var(--deck-teal-ink)' },
  { tag: [tags.attributeName, tags.propertyName], color: 'var(--brown)' },
  { tag: [tags.attributeValue, tags.string], color: 'var(--green)' },
  { tag: [tags.className, tags.definitionKeyword], color: 'var(--deck-teal-ink)' },
  { tag: [tags.number, tags.unit, tags.color], color: 'var(--brown)' },
  { tag: tags.comment, color: 'var(--ink-4)', fontStyle: 'italic' },
])

const theme = EditorView.theme({
  // Long code scrolls inside the editor, keeping the page's Save bar and preview in reach.
  '&': {
    fontSize: '12.5px',
    backgroundColor: 'transparent',
    minHeight: '196px',
    maxHeight: 'min(480px, 60dvh)',
  },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': { lineHeight: '1.75', overflow: 'auto' },
  '.cm-content': {
    fontFamily: "'Geist Mono Variable', ui-monospace, monospace",
    padding: '12px 0 14px',
    caretColor: 'var(--ink-1)',
  },
  '.cm-line': { padding: '0 14px 0 4px' },
  '.cm-gutters': {
    backgroundColor: 'transparent',
    border: 'none',
    color: 'var(--muted)',
    fontFamily: "'Geist Mono Variable', ui-monospace, monospace",
    paddingInlineStart: '8px',
  },
  '.cm-template-field': {
    color: 'var(--accent-text)',
    backgroundColor: 'var(--accent-soft)',
    borderRadius: '4px',
  },
  '.cm-selectionBackground, &.cm-focused .cm-selectionBackground, ::selection': {
    backgroundColor: 'var(--accent-soft) !important',
  },
})

/** `{{Field}}`, `{{#Field}}`, `{{text:Field}}`: marked in the accent, as the field they show. */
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

/**
 * Tab types a tab (indents the lines selected), Shift-Tab unindents, as in a code editor. Escape
 * then Tab still leaves the editor (CodeMirror's tab-focus mode, for two seconds); Escape goes on
 * to the page's own keys.
 */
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

/** A change made from outside (another template shown), not typed. */
const fromOutside = Annotation.define<boolean>()

export interface TemplateCodeHandle {
  /** Puts `text` where the cursor is (a field from the Insert row), and focuses the editor. */
  insert(text: string): void
  /** Replaces the whole text (the styling formatted), as one change Undo takes back. */
  replace(text: string): void
  /**
   * Indents every line by the code's structure, as typing would (what Format falls back to when
   * the code doesn't parse), as one change Undo takes back.
   */
  reindent(): void
}

/**
 * A card template's front or back (HTML in Anki's template language) or its styling (CSS), with
 * line numbers, the fields it shows marked, tabs typed (`tabKeys`), indents following what's
 * typed, and `insert` for the Insert row.
 */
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
  const parent = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView | null>(null)
  const latest = useRef(onChange)
  latest.current = onChange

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

  useEffect(() => {
    if (!parent.current) return
    const editor = new EditorView({
      parent: parent.current,
      state: EditorState.create({
        doc: value,
        extensions: [
          history(),
          tabKeys,
          keymap.of([...defaultKeymap, ...historyKeymap]),
          indentUnit.of('\t'),
          // A line's indent follows what's typed: `}` in styling, a closing tag, back one level.
          indentOnInput(),
          language === 'css' ? css() : html(),
          syntaxHighlighting(highlight),
          fields,
          lineNumbers(),
          EditorView.lineWrapping,
          EditorView.contentAttributes.of({ 'aria-label': label, dir: 'ltr' }),
          EditorView.updateListener.of((update) => {
            const typed = update.transactions.some(
              (transaction) => transaction.docChanged && !transaction.annotation(fromOutside),
            )
            if (typed) latest.current(update.state.doc.toString())
          }),
          theme,
        ],
      }),
    })
    view.current = editor
    return () => {
      editor.destroy()
      view.current = null
    }
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- made per language; value follows below
  }, [language])

  // Another template or side shown, or a change discarded: the editor takes the value.
  useEffect(() => {
    const editor = view.current
    if (!editor || editor.state.doc.toString() === value) return
    editor.dispatch({
      changes: { from: 0, to: editor.state.doc.length, insert: value },
      annotations: fromOutside.of(true),
    })
  }, [value])

  return <div ref={parent} dir="ltr" className="bg-pane/60" />
}
