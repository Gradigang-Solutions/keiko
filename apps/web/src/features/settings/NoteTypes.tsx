import type { QueryMap } from '@keiko/commands'
import { Button } from '@keiko/ui-web/components/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@keiko/ui-web/components/dialog'
import { Input } from '@keiko/ui-web/components/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@keiko/ui-web/components/select'
import { ChevronRight, Copy, Plus, Search } from 'lucide-react'
import { useState } from 'react'
import { UnusedNotice } from '@/components/UnusedNotice'
import { useDevice } from '@/lib/deviceContext'
import { reportFailure } from '@/lib/errors'
import { useT } from '@/lib/language'
import { useNoteTypeName } from '@/lib/noteTypes'
import { usePhone } from '@/lib/phone'
import { useQuery } from '@/lib/read'
import { Group, SettingsPage } from './rows'

type NoteTypeRow = QueryMap['noteType.list']['result'][number]

/** What a note type holds, in a line: its fields, cards and notes. */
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

/**
 * Note types (08i): the note types, filtered by name or field name. One of the user's opens its
 * page; a built-in one only duplicates (it can't change). New note type starts from a copy.
 */
export function NoteTypeSettings() {
  const t = useT()
  const phone = usePhone()
  const { bus } = useDevice()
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
  const open = (noteTypeId: string) =>
    void bus.execute('nav.noteType.open', { noteTypeId }).catch(console.error)

  const row = (type: NoteTypeRow) =>
    type.builtIn ? (
      <div
        key={type.id}
        className="flex items-center gap-3 border-b border-line-soft px-4 py-3 last:border-b-0 sm:px-5"
      >
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex items-center gap-2 text-[14px] font-medium">
            {typeName(type)}
            {!phone && (
              <span className="rounded-md bg-pane px-1.5 py-0.5 text-[10.5px] font-semibold tracking-[0.04em] text-ink-3 uppercase">
                {t('settings.builtIn')}
              </span>
            )}
          </span>
          <span className="text-[12.5px] text-ink-4">{counts(type)}</span>
        </span>
        <Button variant="outline" size="sm" onClick={() => setMaking({ from: type.id })}>
          <Copy />
          {t('noteTypes.duplicate')}
        </Button>
      </div>
    ) : (
      <button
        key={type.id}
        type="button"
        className="flex w-full items-center gap-3 border-b border-line-soft px-4 py-3 text-start last:border-b-0 hover:bg-pane sm:px-5"
        onClick={() => open(type.id)}
      >
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex items-center gap-2 text-[14px] font-medium">
            <span dir="auto" className="truncate">
              {type.name}
            </span>
            {type.imported && (
              <span className="text-[12px] font-normal text-ink-4">{t('noteTypes.fromAnki')}</span>
            )}
          </span>
          <span className="text-[12.5px] text-ink-4">{counts(type)}</span>
        </span>
        <ChevronRight className="size-4 text-muted rtl:-scale-x-100" />
      </button>
    )

  const filterBar = (
    <div className="flex h-12 items-center gap-2.5 border-b border-line-soft ps-4 pe-2.5">
      <label className="flex h-full min-w-0 flex-1 items-center gap-2.5 text-ink-4">
        <Search className="size-4 shrink-0" />
        <input
          value={filter}
          aria-label={t('noteTypes.filter')}
          placeholder={t('noteTypes.filter')}
          className="min-w-0 flex-1 bg-transparent text-[13.5px] text-ink-1 outline-none placeholder:text-ink-4"
          onChange={(event) => setFilter(event.target.value)}
        />
      </label>
      <span className="h-4.5 w-px bg-line" />
      <Button variant="ghost" size="sm" onClick={() => setMaking({ from: 'basic' })}>
        <Plus />
        {t('noteTypes.new')}
      </Button>
    </div>
  )
  const none = <p className="px-5 py-4 text-[13px] text-ink-4">{t('noteTypes.noMatch')}</p>

  // The user's note types without notes, to remove (as Topics offers its unused topics).
  const unused = (types ?? []).filter((type) => !type.builtIn && type.notes === 0)
  const notice = (
    <UnusedNotice
      items={unused.map((type) => ({ id: type.id, label: type.name }))}
      text={(count) => t('noteTypes.unused', { count })}
      title={t('noteTypes.unusedTitle')}
      body={t('noteTypes.unusedBody')}
      removeLabel={(count) => t('noteTypes.unusedRemove', { count })}
      onRemove={(noteTypeIds) =>
        void bus
          .execute('noteType.unused.delete', { noteTypeIds }, { confirmed: true })
          .catch((error: unknown) => reportFailure(t, error))
      }
    />
  )

  return (
    <SettingsPage title={t('settings.noteTypes')} subtitle={t('noteTypes.intro')}>
      {notice}
      {phone ? (
        <>
          <div className="overflow-hidden rounded-xl border border-line bg-surface">
            {filterBar}
          </div>
          {mine.length > 0 && <Group title={t('noteTypes.mine')}>{mine.map(row)}</Group>}
          {builtIn.length > 0 && (
            <Group title={t('noteTypes.builtInGroup')}>{builtIn.map(row)}</Group>
          )}
          {shown.length === 0 && none}
        </>
      ) : (
        <Group title={t('settings.noteTypes')} caption={t('noteTypes.filterCaption')}>
          {filterBar}
          {[...mine, ...builtIn].map(row)}
          {types && shown.length === 0 && none}
        </Group>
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

/**
 * A new note type, a copy of another (its fields, card templates, styling and colours): named,
 * then opened. Duplicate opens it on the type to copy.
 */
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
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t('noteTypes.newTitle')}</DialogTitle>
          <DialogDescription>{t('noteTypes.newBody')}</DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault()
            void make()
          }}
        >
          <label className="flex flex-col gap-1.5 text-[13px] font-medium">
            {t('noteTypes.name')}
            <Input
              autoFocus
              dir="auto"
              value={name}
              placeholder={suggested}
              maxLength={100}
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          <label className="flex flex-col gap-1.5 text-[13px] font-medium">
            {t('noteTypes.startFrom')}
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
          </label>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              {t('dialog.cancel')}
            </Button>
            <Button type="submit" disabled={busy || !source}>
              {t('noteTypes.create')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
