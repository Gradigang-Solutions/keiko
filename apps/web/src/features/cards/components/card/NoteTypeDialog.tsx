import type { NoteType } from '@keiko/core'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@keiko/ui-web/components/dialog'
import { SelectItem } from '@keiko/ui-web/components/select'
import { useEffect, useState } from 'react'
import { useDevice } from '@/shared/lib/device/DeviceContext'
import { reportFailure } from '@/shared/lib/device/errors'
import { useT } from '@/shared/hooks/i18n/useT'
import { useQuery } from '@/shared/hooks/read/useQuery'
import { DialogActions } from '@/shared/ui/dialogs/DialogActions'
import { FormField } from '@/shared/ui/forms/FormField'
import { NullableSelect } from '@/shared/ui/forms/NullableSelect'
import { useNoteTypeName } from '@/shared/hooks/i18n/useNoteTypeName'
import { MapRows } from './MapRows'

function defaults(to: readonly string[], from: readonly string[]): Record<string, string | null> {
  return Object.fromEntries(
    to.map((name, i) => [
      name,
      from.find((old) => old.toLowerCase() === name.toLowerCase()) ?? from[i] ?? null,
    ]),
  )
}

export function NoteTypeDialog({
  noteIds,
  from,
  toId: chosen,
  onClose,
}: {
  noteIds: string[]
  from: NoteType
  toId?: string
  onClose: () => void
}) {
  const t = useT()
  const { bus } = useDevice()
  const typeName = useNoteTypeName()
  const types = useQuery('noteType.list', undefined)
  const [toId, setToId] = useState<string | null>(chosen ?? null)
  const asks = chosen === undefined
  const to = useQuery('noteType.get', toId ? { noteTypeId: toId } : null)
  const [fieldMap, setFieldMap] = useState<Record<string, string | null>>({})
  const [templateMap, setTemplateMap] = useState<Record<string, string | null>>({})
  const oldFields = from.fields.map((field) => field.name)
  const oldTemplates = from.templates.map((template) => template.name)
  const mapsTemplates = to !== undefined && !(to.kind === 'cloze' && from.kind === 'cloze')

  useEffect(() => {
    if (!to || to.id !== toId) return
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
      if (!toId) return
      await bus.execute('note.type.set', {
        noteIds,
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
      <DialogContent className="flex max-h-[90dvh] flex-col sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle>{t('noteTypeChange.title')}</DialogTitle>
          <DialogDescription>
            {to
              ? t('noteTypeChange.body', { from: typeName(from), to: typeName(to) })
              : t('noteTypeChange.pick', { from: typeName(from), count: noteIds.length })}
          </DialogDescription>
        </DialogHeader>
        {asks && (
          <NullableSelect
            value={toId}
            onChange={setToId}
            label={t('noteTypeChange.to')}
            placeholder={t('noteTypeChange.to')}
          >
            {(types ?? [])
              .filter((type) => type.id !== from.id)
              .map((type) => (
                <SelectItem key={type.id} value={type.id}>
                  <span dir="auto">{typeName(type)}</span>
                </SelectItem>
              ))}
          </NullableSelect>
        )}
        {to && (
          <div className="-mx-6 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-6">
            <FormField label={t('noteTypeChange.fields')} gap="2">
              <MapRows
                names={to.fields.map((f) => f.name)}
                choices={oldFields}
                map={fieldMap}
                onChange={setFieldMap}
                none={t('noteTypeChange.empty')}
              />
            </FormField>
            {mapsTemplates && to.kind !== 'cloze' && (
              <FormField label={t('noteTypeChange.cards')} gap="2">
                <MapRows
                  names={to.templates.map((tpl) => tpl.name)}
                  choices={oldTemplates}
                  map={templateMap}
                  onChange={setTemplateMap}
                  none={t('noteTypeChange.newCard')}
                />
              </FormField>
            )}
          </div>
        )}
        <DialogActions
          onCancel={onClose}
          action={t('noteTypeChange.change')}
          disabled={!to}
          onAction={() => void submit()}
        />
      </DialogContent>
    </Dialog>
  )
}
