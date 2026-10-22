import type { EditorView } from '@codemirror/view'
import type { RefObject } from 'react'
import { cloze, prefixLine, wrap } from './editCommands'

const keys: { label: string; run: (view: EditorView) => void }[] = [
  { label: '**', run: (view) => wrap(view, '**') },
  { label: '*', run: (view) => wrap(view, '*') },
  { label: '$', run: (view) => wrap(view, '$') },
  { label: '$$', run: (view) => wrap(view, '$$\n', '\n$$') },
  { label: '[…]', run: (view) => void cloze(false)(view) },
  { label: '</>', run: (view) => wrap(view, '`') },
  { label: '#', run: (view) => prefixLine(view, '# ') },
]

/** The Markdown keys a phone keyboard lacks, above it while the field is focused. */
export function KeyBar({ view }: { view: RefObject<EditorView | null> }) {
  return (
    <div className="flex gap-1 overflow-x-auto border-t border-line-soft bg-pane px-2 py-1.5">
      {keys.map((key) => (
        <button
          key={key.label}
          type="button"
          className="min-w-9 shrink-0 rounded-md border border-line bg-surface px-2 py-1 font-mono text-ui"
          onMouseDown={(event) => {
            // Keeps focus, so the phone keyboard stays up.
            event.preventDefault()
            if (view.current) key.run(view.current)
          }}
        >
          {key.label}
        </button>
      ))}
    </div>
  )
}
