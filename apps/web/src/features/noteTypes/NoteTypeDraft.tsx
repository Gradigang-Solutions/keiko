import type { QueryMap } from '@keiko/commands'
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react'
import { useDevice } from '@/lib/device/DeviceContext'
import { useBusy } from '@/lib/device/errors'
import { useQuery } from '@/lib/read/useQuery'
import { changesOf, draftOf, withEdit, type Draft, type DraftChanges, type Side } from './draft'
import type { TemplateCodeHandle } from './templates/code/TemplateCode'

type NoteTypeDetail = NonNullable<QueryMap['noteType.get']['result']>

interface DraftState {
  type: NoteTypeDetail
  edited: Draft
  dirty: boolean
  changes: DraftChanges | null
  active: NoteTypeDetail['templates'][number]
  selectTemplate: (templateId: string) => void
  side: Side
  chooseSide: (side: Side) => void
  previewSide: 'front' | 'back'
  setPreviewSide: (side: 'front' | 'back') => void
  /** The code of the side being edited. */
  value: string
  edit: (next: string) => void
  discard: () => void
  save: () => Promise<void>
  saving: boolean
  code: RefObject<TemplateCodeHandle | null>
}

const DraftContext = createContext<DraftState | null>(null)

/** The note type being edited and its unsaved template changes, for the pieces inside. */
export function NoteTypeDraft({
  noteTypeId,
  children,
}: {
  noteTypeId: string
  children: ReactNode
}) {
  const { bus } = useDevice()
  const type = useQuery('noteType.get', { noteTypeId })
  const [draft, setDraft] = useState<Draft | null>(null)
  const [templateId, setTemplateId] = useState<string | null>(null)
  const [side, setSide] = useState<Side>('front')
  const [previewSide, setPreviewSide] = useState<'front' | 'back'>('front')
  const [saving, during] = useBusy()
  const code = useRef<TemplateCodeHandle>(null)

  // Taken in as the draft when nothing is edited (a change from elsewhere).
  const saved = type ? draftOf(type) : null
  const edited = draft ?? saved
  const dirty = Boolean(draft && saved && JSON.stringify(draft) !== JSON.stringify(saved))
  useEffect(() => {
    if (draft && saved && JSON.stringify(draft) === JSON.stringify(saved)) setDraft(null)
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- by value
  }, [JSON.stringify(saved)])
  const active =
    type?.templates.find((template) => template.id === templateId) ?? type?.templates[0] ?? null

  if (!type || !edited || !active) return null
  const changes = draft ? changesOf(type, draft) : null
  const state: DraftState = {
    type,
    edited,
    dirty,
    changes,
    active,
    selectTemplate: setTemplateId,
    side,
    chooseSide: (next) => {
      setSide(next)
      if (next !== 'styling') setPreviewSide(next)
    },
    previewSide,
    setPreviewSide,
    value: side === 'styling' ? edited.css : (edited.templates[active.id]?.[side] ?? ''),
    edit: (next) => setDraft(withEdit(edited, side, active.id, next)),
    discard: () => setDraft(null),
    save: () =>
      during(async () => {
        if (!changes) return
        await bus.execute('noteType.update', changes)
        setDraft(null)
      }),
    saving,
    code,
  }
  return <DraftContext.Provider value={state}>{children}</DraftContext.Provider>
}

export function useNoteTypeDraft(): DraftState {
  const state = useContext(DraftContext)
  if (!state) throw new Error('useNoteTypeDraft outside NoteTypeDraft')
  return state
}
