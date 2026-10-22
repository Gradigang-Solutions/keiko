import { defaultKeymap, history, historyKeymap } from '@codemirror/commands'
import { html } from '@codemirror/lang-html'
import { markdown } from '@codemirror/lang-markdown'
import { EditorView, keymap, lineNumbers, placeholder as placeholderText } from '@codemirror/view'
import type { EditorMode } from '@keiko/commands'
import type { FieldFormat, NoteTypeColors } from '@keiko/core'
import { cn } from '@keiko/ui-web/lib/utils'
import { useEffect } from 'react'
import { reportFailure } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'
import { usePhone } from '@/shared/hooks/usePhone'
import { Pill } from '../controls/Pill'
import { useCodeMirror } from '@/shared/hooks/useCodeMirror'
import { cloze } from '@/shared/lib/editor/editCommands'
import { fieldHighlight, fieldTheme } from '@/shared/lib/editor/editorTheme'
import { KeyBar } from './KeyBar'
import { ModeSwitch } from './ModeSwitch'
import { mediaIn, useAddMedia } from '@/shared/hooks/markdownField/useAddMedia'
import { useFieldMode } from '@/shared/hooks/markdownField/useFieldMode'
import { useFieldPreview } from '@/shared/hooks/markdownField/useFieldPreview'

export function MarkdownField({
  label,
  value,
  onChange,
  format = 'markdown',
  defaultMode = 'write',
  autoFocus = false,
  placeholder,
  className,
  media: takesMedia = false,
  colors,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  format?: FieldFormat
  defaultMode?: EditorMode
  autoFocus?: boolean
  placeholder?: string
  className?: string
  media?: boolean
  colors?: NoteTypeColors
}) {
  const t = useT()
  const phone = usePhone()
  const field = useFieldMode(defaultMode)
  const { mode } = field
  const addMedia = useAddMedia(format)
  const addFrom = (editor: EditorView, files: File[], at: number) =>
    addMedia.current(editor, files, at).catch((error: unknown) => reportFailure(t, error))

  const { parent, view } = useCodeMirror({
    value,
    onChange,
    deps: [format],
    extensions: () => [
      history(),
      keymap.of([
        { key: 'Mod-Shift-c', run: cloze(false) },
        { key: 'Mod-Shift-Alt-c', run: cloze(true) },
        // ⌘↵ and ⌘S belong to the form.
        ...defaultKeymap.filter((binding) => binding.key !== 'Mod-Enter'),
        ...historyKeymap,
      ]),
      format === 'html' ? html() : markdown(),
      fieldHighlight,
      lineNumbers(),
      EditorView.editorAttributes.compute(['doc'], (state) => ({
        class: state.doc.lines > 1 ? '' : 'cm-one-line',
      })),
      EditorView.lineWrapping,
      EditorView.perLineTextDirection.of(true),
      EditorView.contentAttributes.of({ 'aria-label': label, dir: 'auto' }),
      ...(placeholder ? [placeholderText(placeholder)] : []),
      EditorView.domEventHandlers({
        focus: field.focus,
        blur: field.blur,
        paste: (event, target) => {
          const list = takesMedia ? mediaIn(event.clipboardData?.files) : []
          if (list.length === 0) return false
          event.preventDefault()
          void addFrom(target, list, target.state.selection.main.from)
          return true
        },
        drop: (event, target) => {
          const list = takesMedia ? mediaIn(event.dataTransfer?.files) : []
          if (list.length === 0) return false
          event.preventDefault()
          const at =
            target.posAtCoords({ x: event.clientX, y: event.clientY }) ??
            target.state.selection.main.head
          void addFrom(target, list, at)
          return true
        },
      }),
      fieldTheme,
    ],
  })
  useEffect(() => {
    if (autoFocus) view.current?.focus()
    return field.release
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- with each editor made
  }, [format])

  const preview = useFieldPreview(value, mode, format, colors)
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <div className="flex items-center gap-2">
        <span className="text-caption font-medium tracking-caps text-ink-4 uppercase">{label}</span>
        {format === 'html' && <Pill mono>HTML</Pill>}
        <ModeSwitch label={label} modes={field.modes} mode={mode} onChange={field.setMode} />
      </div>
      <div className="overflow-hidden rounded-md border border-line bg-surface focus-within:border-brand/60">
        <div ref={parent} className={mode === 'preview' ? 'hidden' : undefined} />
        {phone && field.focused && format === 'markdown' && mode === 'write' && (
          <KeyBar view={view} />
        )}
        {mode !== 'write' && (
          <div
            ref={preview.ref}
            dir="auto"
            className={cn(
              'card-face min-h-[38px] px-3 py-2.5 font-serif text-reading leading-normal',
              mode === 'split' && 'border-t border-line-soft bg-paper',
            )}
            dangerouslySetInnerHTML={{ __html: preview.html }}
          />
        )}
      </div>
    </div>
  )
}
