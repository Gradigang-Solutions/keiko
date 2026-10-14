import type { NoteType } from '@keiko/core'
import { Button } from '@keiko/ui-web/components/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@keiko/ui-web/components/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@keiko/ui-web/components/select'
import { ArrowLeft } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useDevice } from '@/lib/deviceContext'
import { reportFailure } from '@/lib/errors'
import { useT } from '@/lib/language'
import { useQuery } from '@/lib/read'
import { NONE } from '@/components/DeckSelect'
import { useNoteTypeName } from '@/lib/noteTypes'

/** For each new name, the old one at the same name, else at the same position. */
function defaults(to: readonly string[], from: readonly string[]): Record<string, string | null> {
  return Object.fromEntries(
    to.map((name, i) => [
      name,
      from.find((old) => old.toLowerCase() === name.toLowerCase()) ?? from[i] ?? null,
    ]),
  )
}

/** For each new name, a choice of the old one it takes (or `none`). */
function MapRows({
  names,
  choices,
  map,
  onChange,
  none,
}: {
  names: readonly string[]
  choices: readonly string[]
  map: Record<string, string | null>
  onChange: (map: Record<string, string | null>) => void
  none: string
}) {
  return names.map((name) => (
    <div key={name} className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
      <span dir="auto" className="truncate text-[13px] font-medium">
        {name}
      </span>
      <ArrowLeft className="size-3.5 text-ink-4 rtl:-scale-x-100" />
      <Select
        value={map[name] ?? NONE}
        onValueChange={(value) => onChange({ ...map, [name]: value === NONE ? null : value })}
      >
        <SelectTrigger className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NONE}>{none}</SelectItem>
          {choices.map((choice) => (
            <SelectItem key={choice} value={choice}>
              <span dir="auto">{choice}</span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  ))
}

/**
 * Changing a note's type (`note.type.set`): which old field fills each new one, and which old
 * card (with its history) each new template takes over. Cloze to cloze keeps the cards of each
 * cloze number.
 */
export function NoteTypeDialog({
  noteId,
  from,
  toId,
  onClose,
}: {
  noteId: string
  from: NoteType
  toId: string
  onClose: () => void
}) {
  const t = useT()
  const { bus } = useDevice()
  const typeName = useNoteTypeName()
  const to = useQuery('noteType.get', { noteTypeId: toId })
  const [fieldMap, setFieldMap] = useState<Record<string, string | null>>({})
  const [templateMap, setTemplateMap] = useState<Record<string, string | null>>({})
  const oldFields = from.fields.map((field) => field.name)
  const oldTemplates = from.templates.map((template) => template.name)
  const mapsTemplates = to !== undefined && !(to.kind === 'cloze' && from.kind === 'cloze')

  useEffect(() => {
    if (!to) return
    setFieldMap(
      defaults(
        to.fields.map((f) => f.name),
        oldFields,
      ),
    )
    setTemplateMap(
      to.kind === 'cloze'
        ? {}
        : defaults(
            to.templates.map((tpl) => tpl.name),
            oldTemplates,
          ),
    )
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- once the new type is read
  }, [to?.id])

  const submit = async () => {
    try {
      await bus.execute('note.type.set', {
        noteId,
        noteTypeId: toId,
        fieldMap,
        ...(mapsTemplates ? { templateMap } : {}),
      })
      onClose()
    } catch (error) {
      reportFailure(t, error)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle>{t('noteTypeChange.title')}</DialogTitle>
          <DialogDescription>
            {t('noteTypeChange.body', { from: typeName(from), to: to ? typeName(to) : '…' })}
          </DialogDescription>
        </DialogHeader>
        {to && (
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <span className="text-[11.5px] font-medium tracking-[0.04em] text-ink-4 uppercase">
                {t('noteTypeChange.fields')}
              </span>
              <MapRows
                names={to.fields.map((f) => f.name)}
                choices={oldFields}
                map={fieldMap}
                onChange={setFieldMap}
                none={t('noteTypeChange.empty')}
              />
            </div>
            {mapsTemplates && to.kind !== 'cloze' && (
              <div className="flex flex-col gap-2">
                <span className="text-[11.5px] font-medium tracking-[0.04em] text-ink-4 uppercase">
                  {t('noteTypeChange.cards')}
                </span>
                <MapRows
                  names={to.templates.map((tpl) => tpl.name)}
                  choices={oldTemplates}
                  map={templateMap}
                  onChange={setTemplateMap}
                  none={t('noteTypeChange.newCard')}
                />
              </div>
            )}
          </div>
        )}
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            {t('dialog.cancel')}
          </Button>
          <Button disabled={!to} onClick={() => void submit()}>
            {t('noteTypeChange.change')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
