import { EditorView } from '@codemirror/view'

type Styles = Record<string, Record<string, string>>

const mono = "'Geist Mono Variable', ui-monospace, monospace"

const shared: Styles = {
  '&': { backgroundColor: 'transparent' },
  '&.cm-focused': { outline: 'none' },
  '.cm-content': { fontFamily: mono, caretColor: 'var(--ink-1)' },
  '.cm-gutters': { backgroundColor: 'transparent', border: 'none', fontFamily: mono },
  '.cm-selectionBackground, &.cm-focused .cm-selectionBackground, ::selection': {
    backgroundColor: 'var(--accent-soft) !important',
  },
}

/** A code editor's look on the app's surfaces: mono, see-through, the accent selection. */
export function codeTheme(own: Styles) {
  const styles: Styles = { ...shared }
  for (const [selector, style] of Object.entries(own)) {
    styles[selector] = { ...shared[selector], ...style }
  }
  return EditorView.theme(styles)
}
