import type { EditorMode } from '@keiko/commands'
import type { FieldFormat, NoteTypeColors } from '@keiko/core'
import { renderHtml, renderMarkdown } from '@keiko/markdown'
import { useMemo, useState } from 'react'
import { useT } from '@/lib/i18n/useT'
import { useMedia } from '@/lib/files/useMedia'
import { useImageKinds } from '../cards/face/useImageKinds'
import { useSoundButtons } from '../cards/face/useSoundButtons'

/** The rendered field while the preview shows, with its sounds and images working. */
export function useFieldPreview(
  value: string,
  mode: EditorMode,
  format: FieldFormat,
  colors: NoteTypeColors | undefined,
) {
  const t = useT()
  const { resolve: media, version } = useMedia()
  const playLabel = t('card.playSound')
  const html = useMemo(
    () =>
      mode === 'write'
        ? ''
        : format === 'html'
          ? renderHtml(value, { media, playLabel, ...(colors ? { colors } : {}) })
          : renderMarkdown(value, { media, playLabel, ...(colors ? { colors } : {}) }),
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- `media` reads what `version` counts
    [mode, format, value, version, playLabel, colors],
  )
  const [element, setElement] = useState<HTMLDivElement | null>(null)
  useSoundButtons(element)
  useImageKinds(element, html)
  return { html, ref: setElement }
}
