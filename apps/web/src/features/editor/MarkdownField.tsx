import { defaultKeymap, history, historyKeymap } from '@codemirror/commands'
import { html } from '@codemirror/lang-html'
import { markdown } from '@codemirror/lang-markdown'
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language'
import { Annotation, EditorState, Transaction } from '@codemirror/state'
import { EditorView, keymap, lineNumbers, placeholder as placeholderText } from '@codemirror/view'
import type { EditorMode } from '@keiko/commands'
import { clozeNumbersIn, type FieldFormat } from '@keiko/core'
import { renderHtml, renderMarkdown } from '@keiko/markdown'
import { tags } from '@lezer/highlight'
import { cn } from 'cn'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { useUiAction } from '@/lib/actions'
import { usePhone } from '@/lib/phone'
import { useT } from '@/lib/language'
import { useMedia } from '@/lib/media'

/** Source colouring on the design system's tokens, light in both themes. */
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

const theme = EditorView.theme({
  '&': { fontSize: '13px', backgroundColor: 'transparent' },
  '&.cm-focused': { outline: 'none' },
  '.cm-content': {
    fontFamily: "'Geist Mono Variable', ui-monospace, monospace",
    padding: '9px 0',
    caretColor: 'var(--ink-1)',
  },
  '.cm-line': { padding: '0 12px' },
  '.cm-gutters': {
    backgroundColor: 'transparent',
    border: 'none',
    color: 'var(--ink-4)',
    fontFamily: "'Geist Mono Variable', ui-monospace, monospace",
  },
  '&.cm-one-line .cm-gutters': { display: 'none' },
  '.cm-placeholder': { color: 'var(--ink-4)' },
  '.cm-selectionBackground, &.cm-focused .cm-selectionBackground, ::selection': {
    backgroundColor: 'var(--accent-soft) !important',
  },
})

/**
 * Wraps the selection in a cloze deletion (Anki's Ctrl+Shift+C): the next number, or with Alt
 * the last one used, so two deletions show on the same card.
 */
function cloze(same: boolean) {
  return (view: EditorView) => {
    const numbers = clozeNumbersIn(view.state.doc.toString())
    const last = numbers.at(-1) ?? 0
    const n = same ? Math.max(1, last) : last + 1
    const { from, to } = view.state.selection.main
    const text = view.state.sliceDoc(from, to)
    const open = `{{c${n}::`
    view.dispatch({
      changes: { from, to, insert: `${open}${text}}}` },
      // Empty: the cursor goes inside, to type the deletion.
      selection: { anchor: text ? from + open.length + text.length + 2 : from + open.length },
    })
    return true
  }
}

/** Wraps the selection in `before` and `after` (`**bold**`), or puts the cursor between them. */
function wrap(view: EditorView, before: string, after = before) {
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

/** Starts the cursor's line with `prefix` (`# ` for a heading). */
function prefixLine(view: EditorView, prefix: string) {
  const line = view.state.doc.lineAt(view.state.selection.main.head)
  view.dispatch({ changes: { from: line.from, insert: prefix } })
  view.focus()
}

/** The Markdown key bar a phone shows under a field being written (06 M09). */
const keyBar: { label: string; run: (view: EditorView) => void }[] = [
  { label: '**', run: (view) => wrap(view, '**') },
  { label: '*', run: (view) => wrap(view, '*') },
  { label: '$', run: (view) => wrap(view, '$') },
  { label: '$$', run: (view) => wrap(view, '$$\n', '\n$$') },
  { label: '[…]', run: (view) => void cloze(false)(view) },
  { label: '</>', run: (view) => wrap(view, '`') },
  { label: '#', run: (view) => prefixLine(view, '# ') },
]

/** Marks a change that brings the field to its value from outside: not something typed. */
const fromOutside = Annotation.define<boolean>()

/** Which field the preview shortcut acts on: the last one focused. */
let focusedField: string | null = null

const nextMode: Record<EditorMode, EditorMode> = {
  write: 'split',
  split: 'preview',
  preview: 'write',
}

/**
 * A field's source, as written: Markdown (with KaTeX) for fields written in Keiko, HTML for
 * imported ones. Write shows the source, Split the source with its preview below, Preview the
 * preview alone (`ui.editor.preview.set` cycles the field last focused). The source is mono with
 * light colouring, line numbers once it has several lines; ⌘⇧C makes a cloze deletion.
 */
export function MarkdownField({
  label,
  value,
  onChange,
  format = 'markdown',
  defaultMode = 'write',
  autoFocus = false,
  placeholder,
  className,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  format?: FieldFormat
  defaultMode?: EditorMode
  autoFocus?: boolean
  placeholder?: string
  className?: string
}) {
  const t = useT()
  const id = useId()
  const phone = usePhone()
  const [chosen, setMode] = useState<EditorMode>(defaultMode)
  // A phone has no room for Split: the source, or the preview.
  const mode: EditorMode = phone && chosen === 'split' ? 'write' : chosen
  const [focused, setFocused] = useState(false)
  const parent = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView | null>(null)
  const latest = useRef(onChange)
  latest.current = onChange

  useUiAction('editor.preview.set', (action) => {
    if (focusedField === id) setMode(action.mode ?? nextMode[mode])
  })

  // The editor lives as long as the field; its value follows `value` from outside.
  useEffect(() => {
    if (!parent.current) return
    const editor = new EditorView({
      parent: parent.current,
      state: EditorState.create({
        doc: value,
        extensions: [
          history(),
          keymap.of([
            { key: 'Mod-Shift-c', run: cloze(false) },
            { key: 'Mod-Shift-Alt-c', run: cloze(true) },
            // ⌘↵ and ⌘S belong to the form (add, save).
            ...defaultKeymap.filter((binding) => binding.key !== 'Mod-Enter'),
            ...historyKeymap,
          ]),
          format === 'html' ? html() : markdown(),
          syntaxHighlighting(highlight),
          lineNumbers(),
          // One line: no line numbers.
          EditorView.editorAttributes.compute(['doc'], (state) => ({
            class: state.doc.lines > 1 ? '' : 'cm-one-line',
          })),
          EditorView.lineWrapping,
          EditorView.perLineTextDirection.of(true),
          EditorView.contentAttributes.of({ 'aria-label': label, dir: 'auto' }),
          ...(placeholder ? [placeholderText(placeholder)] : []),
          EditorView.domEventHandlers({
            focus: () => {
              focusedField = id
              setFocused(true)
            },
            blur: () => setFocused(false),
          }),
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
    if (autoFocus) editor.focus()
    return () => {
      editor.destroy()
      view.current = null
      if (focusedField === id) focusedField = null
    }
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- made once; value follows below
  }, [format])

  useEffect(() => {
    const editor = view.current
    if (!editor) return
    const current = editor.state.doc.toString()
    if (current !== value) {
      editor.dispatch({
        changes: { from: 0, to: current.length, insert: value },
        annotations: [fromOutside.of(true), Transaction.addToHistory.of(false)],
      })
    }
  }, [value])

  // Media named in the field: the files an import put on this device.
  const { resolve: media, version } = useMedia()
  const preview = useMemo(
    () =>
      mode === 'write'
        ? ''
        : format === 'html'
          ? renderHtml(value, { media })
          : renderMarkdown(value, { media }),
    // `version`: media found since the last render.
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- `media` reads what `version` counts
    [mode, format, value, version],
  )
  const modes: EditorMode[] = phone ? ['write', 'preview'] : ['write', 'split', 'preview']
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <div className="flex items-center gap-2">
        <span className="text-[11.5px] font-medium tracking-[0.04em] text-ink-4 uppercase">
          {label}
        </span>
        {format === 'html' && (
          <span className="rounded-[4px] bg-pane px-1 font-mono text-[10.5px] text-ink-4">
            HTML
          </span>
        )}
        <div role="radiogroup" aria-label={label} className="ms-auto flex gap-0.5">
          {modes.map((m) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={mode === m}
              onClick={() => setMode(m)}
              className={cn(
                'rounded-md px-2 py-0.5 text-[11.5px]',
                mode === m ? 'bg-pane font-medium text-ink-1' : 'text-ink-4 hover:text-ink-2',
              )}
            >
              {t(`editor.${m}`)}
            </button>
          ))}
        </div>
      </div>
      <div className="overflow-hidden rounded-md border border-line bg-surface focus-within:border-brand/60">
        <div ref={parent} className={mode === 'preview' ? 'hidden' : undefined} />
        {phone && focused && format === 'markdown' && mode === 'write' && (
          <div className="flex gap-1 overflow-x-auto border-t border-line-soft bg-pane px-2 py-1.5">
            {keyBar.map((key) => (
              <button
                key={key.label}
                type="button"
                className="min-w-9 shrink-0 rounded-md border border-line bg-surface px-2 py-1 font-mono text-[13px]"
                onMouseDown={(event) => {
                  // The field keeps focus (and the keyboard stays up).
                  event.preventDefault()
                  if (view.current) key.run(view.current)
                }}
              >
                {key.label}
              </button>
            ))}
          </div>
        )}
        {mode !== 'write' && (
          <div
            dir="auto"
            className={cn(
              'card-face min-h-[38px] px-3 py-2.5 font-serif text-[16px] leading-[1.5]',
              mode === 'split' && 'border-t border-line-soft bg-paper',
            )}
            dangerouslySetInnerHTML={{ __html: preview }}
          />
        )}
      </div>
    </div>
  )
}
