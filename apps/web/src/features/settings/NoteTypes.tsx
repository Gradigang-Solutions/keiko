import type { QueryMap } from '@keiko/commands'
import { Button } from '@keiko/ui-web/components/button'
import { Input } from '@keiko/ui-web/components/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@keiko/ui-web/components/select'
import { Copy, Plus } from 'lucide-react'
import { useState } from 'react'
import { UnusedNotice } from '@/components/UnusedNotice'
import { useDevice } from '@/lib/deviceContext'
import { reportFailure, useRun } from '@/lib/errors'
import { useT } from '@/lib/language'
import { useNoteTypeName } from '@/lib/noteTypes'
import { usePhone } from '@/lib/phone'
import { useQuery } from '@/lib/read'
import { SettingsPage } from './rows'
import { Pill } from '@/components/controls/Pill'
import { FormDialog } from '@/components/dialogs/FormDialog'
import { EmptyNote } from '@/components/feedback/EmptyNote'
import { FilterField } from '@/components/forms/FilterField'
import { FormField } from '@/components/forms/FormField'
import { Panel } from '@/components/panel/Panel'
import { ItemRow } from '@/components/rows/ItemRow'
import { SettingsGroup } from '@/components/settings/SettingsGroup'

type NoteTypeRow = QueryMap['noteType.list']['result'][number]

function useCounts() {
  const t = useT()
  return (type: NoteTypeRow) =>
    [
      t('noteTypes.fieldCount', { count: type.fields.length }),
      type.kind === 'cloze'
        ? t('noteTypes.clozeCards')
        : t('noteTypes.cardCount', { count: type.templates.length }),
      type.notes === 0 ? t('noteTypes.noNotes') : t('settings.notesCount', { count: type.notes }),
    ].join(' · ')
}

export function NoteTypeSettings() {
  const t = useT()
  const phone = usePhone()
  const run = useRun()
  const typeName = useNoteTypeName()
  const counts = useCounts()
  const types = useQuery('noteType.list', undefined)
  const [filter, setFilter] = useState('')
  const [making, setMaking] = useState<{ from: string } | null>(null)
  const wanted = filter.trim().toLowerCase()
  const shown = (types ?? []).filter(
    (type) =>
      !wanted ||
      typeName(type).toLowerCase().includes(wanted) ||
      type.fields.some((field) => field.toLowerCase().includes(wanted)),
  )
  const mine = shown.filter((type) => !type.builtIn)
  const builtIn = shown.filter((type) => type.builtIn)
  const open = (noteTypeId: string) => run('nav.noteType.open', { noteTypeId })

  const row = (type: NoteTypeRow) =>
    type.builtIn ? (
      <ItemRow
        key={type.id}
        title={typeName(type)}
        badge={
          !phone && (
            <Pill caps radius="md">
              {t('settings.builtIn')}
            </Pill>
          )
        }
        meta={counts(type)}
        end={
          <Button variant="outline" size="sm" onClick={() => setMaking({ from: type.id })}>
            <Copy />
            {t('noteTypes.duplicate')}
          </Button>
        }
      />
    ) : (
      <ItemRow
        key={type.id}
        title={type.name}
        badge={
          type.imported && <span className="text-meta text-ink-4">{t('noteTypes.fromAnki')}</span>
        }
        meta={counts(type)}
        chevron
        onClick={() => open(type.id)}
      />
    )

  const filterBar = (
    <FilterField
      frame="bar"
      size="lg"
      value={filter}
      onChange={setFilter}
      label={t('noteTypes.filter')}
      placeholder={t('noteTypes.filter')}
      end={
        <>
          <span className="h-4.5 w-px bg-line" />
          <Button variant="ghost" size="sm" onClick={() => setMaking({ from: 'basic' })}>
            <Plus />
            {t('noteTypes.new')}
          </Button>
        </>
      }
    />
  )
  const none = (
    <EmptyNote align="start" inset>
      {t('noteTypes.noMatch')}
    </EmptyNote>
  )

  const unused = (types ?? []).filter((type) => !type.builtIn && type.notes === 0)
  const notice = (
    <UnusedNotice
      items={unused.map((type) => ({ id: type.id, label: type.name }))}
      text={(count) => t('noteTypes.unused', { count })}
      title={t('noteTypes.unusedTitle')}
      body={t('noteTypes.unusedBody')}
      removeLabel={(count) => t('noteTypes.unusedRemove', { count })}
      onRemove={(noteTypeIds) =>
        run('noteType.unused.delete', { noteTypeIds }, { confirmed: true })
      }
    />
  )

  return (
    <SettingsPage title={t('settings.noteTypes')}>
      {notice}
      {phone ? (
        <>
          <Panel clip="hidden">{filterBar}</Panel>
          {mine.length > 0 && (
            <SettingsGroup title={t('noteTypes.mine')}>{mine.map(row)}</SettingsGroup>
          )}
          {builtIn.length > 0 && (
            <SettingsGroup title={t('noteTypes.builtInGroup')}>{builtIn.map(row)}</SettingsGroup>
          )}
          {shown.length === 0 && none}
        </>
      ) : (
        <SettingsGroup title={t('settings.noteTypes')} caption={t('noteTypes.filterCaption')}>
          {filterBar}
          {[...mine, ...builtIn].map(row)}
          {types && shown.length === 0 && none}
        </SettingsGroup>
      )}
      {making && (
        <NewNoteTypeDialog
          from={making.from}
          onClose={() => setMaking(null)}
          onMade={(noteTypeId) => open(noteTypeId)}
        />
      )}
    </SettingsPage>
  )
}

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
  const [busy, setBusy] = useState(false)
  const suggested = source ? t('noteTypes.copyName', { name: typeName(source) }) : ''
  const make = async () => {
    setBusy(true)
    try {
      const { noteTypeId } = await bus.execute('noteType.create', {
        name: name.trim() || suggested,
        from: base,
      })
      onClose()
      onMade(noteTypeId)
    } catch (error) {
      reportFailure(t, error)
    } finally {
      setBusy(false)
    }
  }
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
