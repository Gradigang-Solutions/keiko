import type { QueryMap } from '@keiko/commands'
import {
  createContext,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react'
import { useDevice } from '@/shared/hooks/device/useDevice'
import { useBusy } from '@/shared/hooks/device/useRun'
import { useOpenWork } from '@/shared/hooks/screen/useOpenWork'
import { useQuery } from '@/shared/hooks/read/useQuery'
import {
  changesOf,
  draftOf,
  withEdit,
  type Draft,
  type DraftChanges,
  type Side,
} from '../lib/draft'
import type { TemplateCodeHandle } from './templates/TemplateCode'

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
  value: string
  edit: (next: string) => void
  discard: () => void
  save: () => Promise<void>
  saving: boolean
  code: RefObject<TemplateCodeHandle | null>
}

const DraftContext = createContext<DraftState | null>(null)

export function NoteTypeDraft({
  noteTypeId,
  children,
}: {
  noteTypeId: string
  children: ReactNode
}) {
  const type = useQuery('noteType.get', { noteTypeId })
  if (!type?.templates[0]) return null
  return (
    <LoadedDraft type={type} first={type.templates[0]}>
      {children}
    </LoadedDraft>
  )
}

function LoadedDraft({
  type,
  first,
  children,
}: {
  type: NoteTypeDetail
  first: DraftState['active']
  children: ReactNode
}) {
  const { bus } = useDevice()
  const { draft, setDraft, edited, dirty } = useDraft(type)
  const [templateId, setTemplateId] = useState<string | null>(null)
  const [side, setSide] = useState<Side>('front')
  const [previewSide, setPreviewSide] = useState<'front' | 'back'>('front')
  const [saving, during] = useBusy()
  const code = useRef<TemplateCodeHandle>(null)
  const active = type.templates.find((template) => template.id === templateId) ?? first
  const state = useMemo<DraftState>(() => {
    const changes = draft ? changesOf(type, draft) : null
    return {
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
  }, [bus, type, draft, setDraft, edited, dirty, active, side, previewSide, saving, during])
  return <DraftContext.Provider value={state}>{children}</DraftContext.Provider>
}

function useDraft(type: NoteTypeDetail) {
  const [draft, setDraft] = useState<Draft | null>(null)
  // Taken in as the draft when nothing is edited (a change from elsewhere).
  const saved = useMemo(() => draftOf(type), [type])
  const dirty = draft !== null && JSON.stringify(draft) !== JSON.stringify(saved)
  useOpenWork(dirty)
  if (draft && !dirty) setDraft(null)
  return { draft, setDraft, edited: draft ?? saved, dirty }
}

export function useNoteTypeDraft(): DraftState {
  const state = useContext(DraftContext)
  if (!state) throw new Error('useNoteTypeDraft outside NoteTypeDraft')
  return state
}
