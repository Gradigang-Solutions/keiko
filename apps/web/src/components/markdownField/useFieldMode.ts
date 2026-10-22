import type { EditorMode } from '@keiko/commands'
import { useId, useState } from 'react'
import { useUiAction } from '@/lib/device/uiActions'
import { usePhone } from '@/lib/screen/usePhone'

const nextMode: Record<EditorMode, EditorMode> = {
  write: 'split',
  split: 'preview',
  preview: 'write',
}

/** The field the preview shortcut acts on: the last one focused. */
let focusedField: string | null = null

/** The field's mode (no split on a phone), and whether it's focused. */
export function useFieldMode(defaultMode: EditorMode) {
  const id = useId()
  const phone = usePhone()
  const [chosen, setMode] = useState<EditorMode>(defaultMode)
  const mode: EditorMode = phone && chosen === 'split' ? 'write' : chosen
  const [focused, setFocused] = useState(false)
  useUiAction('editor.preview.set', (action) => {
    if (focusedField === id) setMode(action.mode ?? nextMode[mode])
  })
  const modes: EditorMode[] = phone ? ['write', 'preview'] : ['write', 'split', 'preview']
  return {
    mode,
    setMode,
    modes,
    focused,
    focus() {
      focusedField = id
      setFocused(true)
    },
    blur: () => setFocused(false),
    /** The field's editor is gone. */
    release() {
      if (focusedField === id) focusedField = null
    },
  }
}
