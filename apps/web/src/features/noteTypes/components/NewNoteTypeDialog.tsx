import { Input } from '@keiko/ui-web/components/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@keiko/ui-web/components/select'
import { useState } from 'react'
import { FormDialog } from '@/shared/ui/dialogs/FormDialog'
import { FormField } from '@/shared/ui/forms/FormField'
import { useDevice } from '@/shared/lib/device/DeviceContext'
import { useBusy } from '@/shared/lib/device/errors'
import { useT } from '@/shared/hooks/i18n/useT'
import { useNoteTypeName } from '@/shared/hooks/i18n/useNoteTypeName'
import { useQuery } from '@/shared/hooks/read/useQuery'

export function NewNoteTypeDialog({
  from,
  onClose,
  onMade,
}: {
  from: string
  onClose: () => void
  onMade: (noteTypeId: string) => void
}) {
  const t = useT()
  const { bus } = useDevice()
  const typeName = useNoteTypeName()
  const types = useQuery('noteType.list', undefined)
  const [base, setBase] = useState(from)
  const source = types?.find((type) => type.id === base)
  const [name, setName] = useState('')
  const [busy, during] = useBusy()
  const suggested = source ? t('noteTypes.copyName', { name: typeName(source) }) : ''
  const make = () =>
    during(async () => {
      const { noteTypeId } = await bus.execute('noteType.create', {
        name: name.trim() || suggested,
        from: base,
      })
      onClose()
      onMade(noteTypeId)
    })
  return (
    <FormDialog
      onClose={onClose}
      title={t('noteTypes.newTitle')}
      description={t('noteTypes.newBody')}
      gap="4"
      submitLabel={t('noteTypes.create')}
      submitDisabled={busy || !source}
      onSubmit={() => void make()}
    >
      <FormField label={t('noteTypes.name')} htmlFor="new-note-type-name">
        <Input
          id="new-note-type-name"
          autoFocus
          dir="auto"
          value={name}
          placeholder={suggested}
          maxLength={100}
          onChange={(event) => setName(event.target.value)}
        />
      </FormField>
      <FormField label={t('noteTypes.startFrom')}>
        <Select value={base} onValueChange={setBase}>
          <SelectTrigger aria-label={t('noteTypes.startFrom')}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(types ?? []).map((type) => (
              <SelectItem key={type.id} value={type.id}>
                <span dir="auto">{typeName(type)}</span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </FormField>
    </FormDialog>
  )
}
