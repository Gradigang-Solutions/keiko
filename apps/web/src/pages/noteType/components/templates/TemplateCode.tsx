import { defaultKeymap, history, historyKeymap } from '@codemirror/commands'
import { css } from '@codemirror/lang-css'
import { html } from '@codemirror/lang-html'
import { indentOnInput, indentRange, indentUnit, syntaxHighlighting } from '@codemirror/language'
import { EditorView, keymap, lineNumbers } from '@codemirror/view'
import { useImperativeHandle, type Ref } from 'react'
import { useCodeMirror } from '@/shared/hooks/useCodeMirror'
import { fields, highlight, tabKeys, theme } from '../../lib/codeExtensions'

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
