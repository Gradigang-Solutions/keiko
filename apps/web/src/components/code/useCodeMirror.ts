import { Annotation, EditorState, type Extension, Transaction } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { useEffect, useRef } from 'react'

const fromOutside = Annotation.define<boolean>()

/**
 * A CodeMirror editor in `parent`, made again when `deps` change. What's typed goes to
 * `onChange`; a new `value` from outside replaces the text, out of the undo history unless
 * `undoOutside`.
 */
export function useCodeMirror({
  value,
  onChange,
  extensions,
  deps,
  undoOutside = false,
}: {
  value: string
  onChange: (value: string) => void
  extensions: () => Extension[]
  deps: readonly unknown[]
  undoOutside?: boolean
}) {
  const parent = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView | null>(null)
  const latest = useRef(onChange)
  latest.current = onChange

  useEffect(() => {
    if (!parent.current) return
    const editor = new EditorView({
      parent: parent.current,
      state: EditorState.create({
        doc: value,
        extensions: [
          ...extensions(),
          EditorView.updateListener.of((update) => {
            const typed = update.transactions.some(
              (transaction) => transaction.docChanged && !transaction.annotation(fromOutside),
            )
            if (typed) latest.current(update.state.doc.toString())
          }),
        ],
      }),
    })
    view.current = editor
    return () => {
      editor.destroy()
      view.current = null
    }
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- made per `deps`; value follows below
  }, deps)

  useEffect(() => {
    const editor = view.current
    if (!editor || editor.state.doc.toString() === value) return
    editor.dispatch({
      changes: { from: 0, to: editor.state.doc.length, insert: value },
      annotations: undoOutside
        ? fromOutside.of(true)
        : [fromOutside.of(true), Transaction.addToHistory.of(false)],
    })
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- follows the value alone
  }, [value])

  return { parent, view }
}
