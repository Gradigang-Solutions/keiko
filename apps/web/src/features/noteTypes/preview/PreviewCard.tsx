import type { NoteType } from '@keiko/core'
import { cssVariables, themeOf, type ThemeMode } from '@keiko/tokens'
import { Moon, Sun } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useT } from '@/lib/i18n/useT'
import { useMedia } from '@/lib/files/useMedia'
import { useLastAnswer } from '@/lib/read/useLastAnswer'
import { useQuery } from '@/lib/read/useQuery'
import { ThemeContext, useChosenThemes } from '@/theme/theme'
import { CardFace } from '@/components/cards/face/CardFace'
import type { Platform } from '@/components/cards/face/platform'
import { renderFaces, type FaceSource } from '@/components/cards/face/renderFaces'
import { SAMPLE_PICTURE, sampleNote, sampleSound } from './sample'

const SCOPE = 'note-type-preview'

/** The card rendered in the chosen theme: a note's card, or the sample note's. */
export function PreviewCard({
  noteType,
  templateId,
  templateName,
  cardId,
  sample,
  side,
  theme,
  platform,
}: {
  noteType: NoteType
  templateId: string
  templateName: string
  cardId: string | undefined
  sample: boolean
  side: 'front' | 'back'
  theme: ThemeMode
  platform: Platform
}) {
  const chosen = useChosenThemes()
  const faces = usePreviewFaces(noteType, templateId, cardId, sample)
  return (
    <ThemeContext.Provider value={theme}>
      <div
        data-theme={theme}
        style={cssVariables(themeOf(chosen?.[theme] ?? ''))}
        className="m-4 flex min-h-[380px] flex-col gap-4 rounded-2xl border border-line bg-review-card px-6 pt-5 pb-7 text-ink-1"
      >
        <span className="flex items-center gap-1.5 text-caption text-ink-4">
          {theme === 'dark' ? <Moon className="size-3" /> : <Sun className="size-3" />}
          <span dir="auto">
            {noteType.name} · {templateName}
          </span>
        </span>
        {faces &&
          (side === 'front' ? (
            <CardFace html={faces.front} scope={SCOPE} css={faces.css} platform={platform} fill />
          ) : faces.whole ? (
            <CardFace html={faces.back} scope={SCOPE} css={faces.css} platform={platform} fill />
          ) : (
            <>
              <CardFace html={faces.front} scope={SCOPE} css={faces.css} platform={platform} />
              <hr className="border-line" />
              <CardFace html={faces.back} scope={SCOPE} css={faces.css} platform={platform} fill />
            </>
          ))}
      </div>
    </ThemeContext.Provider>
  )
}

function usePreviewFaces(
  noteType: NoteType,
  templateId: string,
  cardId: string | undefined,
  sample: boolean,
) {
  const t = useT()
  const face = useLastAnswer(useQuery('card.face.get', cardId ? { cardId } : null))
  const { resolve, version } = useMedia()
  const playLabel = t('card.playSound')
  const [sound] = useState(sampleSound)
  return useMemo(() => {
    const media = (name: string) =>
      name === 'keiko-sample-picture.svg'
        ? SAMPLE_PICTURE
        : name === 'keiko-sample-sound.wav'
          ? sound
          : resolve(name)
    const source: FaceSource | null =
      face && !sample
        ? { ...face, noteType }
        : sample
          ? {
              card: { slot: noteType.kind === 'cloze' ? 'c1' : templateId, flag: null },
              note: sampleNote(noteType, (field) => t('noteTypes.sampleWord', { field })),
              noteType,
              deckPath: noteType.name,
            }
          : null
    if (!source) return null
    try {
      return renderFaces(source, SCOPE, media, playLabel)
    } catch {
      // A template that doesn't parse yet (typing `{{#Fie`): the preview waits for it.
      return null
    }
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- `resolve` reads what `version` counts
  }, [face, sample, noteType, templateId, playLabel, version, sound])
}
