import { Button } from '@keiko/ui-web/components/button'
import { Plus } from 'lucide-react'
import { useState } from 'react'
import { useRun } from '@/lib/device/errors'
import { useT } from '@/lib/i18n/useT'
import { useNoteTypeName } from '@/lib/i18n/useNoteTypeName'
import { usePhone } from '@/lib/screen/usePhone'
import { useQuery } from '@/lib/read/useQuery'
import { EmptyNote } from '@/components/feedback/EmptyNote'
import { FilterField } from '@/components/forms/FilterField'
import { Panel } from '@/components/panel/Panel'
import { SettingsGroup } from '@/components/settings/SettingsGroup'
import { NewNoteTypeDialog } from '../NewNoteTypeDialog'
import { NoteTypeRow, type NoteTypeListRow } from './NoteTypeRow'
import { UnusedNotice } from './UnusedNotice'

/** The note types settings section: the filter and New, the user's types and the built-in ones. */
export function NoteTypeList() {
  const t = useT()
  const phone = usePhone()
  const run = useRun()
  const { types, shown, filter, setFilter } = useFilteredTypes()
  const [making, setMaking] = useState<{ from: string } | null>(null)
  const mine = shown.filter((type) => !type.builtIn)
  const builtIn = shown.filter((type) => type.builtIn)
  const row = (type: NoteTypeListRow) => (
    <NoteTypeRow key={type.id} type={type} onDuplicate={() => setMaking({ from: type.id })} />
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
  return (
    <>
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
          onMade={(noteTypeId) => run('nav.noteType.open', { noteTypeId })}
        />
      )}
    </>
  )
}

function useFilteredTypes() {
  const typeName = useNoteTypeName()
  const types = useQuery('noteType.list', undefined)
  const [filter, setFilter] = useState('')
  const wanted = filter.trim().toLowerCase()
  const shown = (types ?? []).filter(
    (type) =>
      !wanted ||
      typeName(type).toLowerCase().includes(wanted) ||
      type.fields.some((field) => field.toLowerCase().includes(wanted)),
  )
  return { types, shown, filter, setFilter }
}
