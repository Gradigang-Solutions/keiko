import type { EditorView } from '@codemirror/view'
import { clozeNumbersIn } from '@keiko/core'

/** Wraps the selection in a cloze: the next number, or the last one again with `same`. */
export function cloze(same: boolean) {
  return (view: EditorView) => {
    const numbers = clozeNumbersIn(view.state.doc.toString())
    const last = numbers.at(-1) ?? 0
    const n = same ? Math.max(1, last) : last + 1
    const { from, to } = view.state.selection.main
    const text = view.state.sliceDoc(from, to)
    const open = `{{c${n}::`
    view.dispatch({
      changes: { from, to, insert: `${open}${text}}}` },
      selection: { anchor: text ? from + open.length + text.length + 2 : from + open.length },
    })
    return true
  }
}

export function wrap(view: EditorView, before: string, after = before) {
  const { from, to } = view.state.selection.main
  const text = view.state.sliceDoc(from, to)
  view.dispatch({
    changes: { from, to, insert: `${before}${text}${after}` },
    selection: text
      ? { anchor: from, head: from + before.length + text.length + after.length }
      : { anchor: from + before.length },
  })
  view.focus()
}

export function prefixLine(view: EditorView, prefix: string) {
  const line = view.state.doc.lineAt(view.state.selection.main.head)
  view.dispatch({ changes: { from: line.from, insert: prefix } })
  view.focus()
}
