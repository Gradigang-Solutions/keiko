import { useRef, useState, type ReactNode } from 'react'
import { useRun } from '@/lib/device/errors'
import { useT } from '@/lib/i18n/useT'
import { useQuery } from '@/lib/read/useQuery'
import { useScreenKeys } from '@/lib/keys/useScreenKeys'
import { CardFace } from '@/components/cards/face/CardFace'
import { useCardFaces } from '@/components/cards/face/useCardFaces'
import { EmptyNote } from '@/components/feedback/EmptyNote'
import { Panel } from '@/components/panel/Panel'
import { CardInfo } from '../card/CardInfo'
import { NoteTypeDialog } from '../card/NoteTypeDialog'
import { CardEditorFooter } from './CardEditorFooter'
import { CardEditorHeader } from './CardEditorHeader'
import { CardFields } from './CardFields'
import { useCardDraft } from './useCardDraft'

const SCOPE = 'editor-card'

/** The card's note to edit, or the card as in review; its figures and history under it. */
export function CardEditor({
  cardId,
  header,
  controls,
  escapeCloses = true,
  onClose,
}: {
  cardId: string
  header?: ReactNode
  controls?: ReactNode
  escapeCloses?: boolean
  onClose?: () => void
}) {
  const t = useT()
  const run = useRun()
  const root = useRef<HTMLDivElement>(null)
  const { card, current, dirty, saveNow, edit, discard, cancel } = useCardDraft(cardId)
  const noteType = useQuery('noteType.get', card ? { noteTypeId: card.noteTypeId } : null)
  const [preview, setPreview] = useState(false)
  const [changingType, setChangingType] = useState<string | null>(null)

  useScreenKeys(
    'cardEditor',
    {
      'card.update': () => void saveNow(),
      'ui.cardEditor.close': () => escapeCloses && onClose?.(),
    },
    {},
    root,
  )
  useScreenKeys(
    'cardForm',
    {
      'ui.editor.preview.set': () => run('ui.editor.preview.set'),
    },
    {},
    root,
  )

  return (
    <div ref={root} className="flex h-full min-h-0 flex-col">
      <CardEditorHeader
        header={header}
        controls={controls}
        preview={preview}
        onPreview={() => setPreview((on) => !on)}
        onCancel={() => {
          cancel()
          onClose?.()
        }}
        onSave={() => void saveNow().then(() => onClose?.())}
      />
      {card === null ? (
        <EmptyNote align="start" inset className="flex-1">
          {t('editor.cardGone')}
        </EmptyNote>
      ) : !card || !current || !noteType ? (
        <div className="flex-1" />
      ) : (
        <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-4 py-4">
          {preview ? (
            <ReviewPreview cardId={cardId} />
          ) : (
            <CardFields
              noteType={noteType}
              draft={current}
              onEdit={edit}
              onChangeType={setChangingType}
            />
          )}
          <CardInfo cardId={cardId} />
        </div>
      )}
      <CardEditorFooter dirty={dirty} onDiscard={discard} onSave={() => void saveNow()} />
      {card && noteType && changingType && changingType !== noteType.id && (
        <NoteTypeDialog
          noteIds={[card.noteId]}
          from={noteType}
          toId={changingType}
          onClose={() => setChangingType(null)}
        />
      )}
    </div>
  )
}

function ReviewPreview({ cardId }: { cardId: string }) {
  const faces = useCardFaces(cardId, SCOPE)
  if (!faces) return null
  return (
    <Panel pad="normal" size="sm">
      <CardFace
        html={faces.front}
        scope={SCOPE}
        css={faces.css}
        className="font-serif text-title leading-[1.3]"
      />
      <div className="h-px bg-line-soft" />
      <CardFace
        html={faces.back}
        scope={SCOPE}
        css={faces.css}
        className="font-serif text-reading leading-normal"
      />
    </Panel>
  )
}
