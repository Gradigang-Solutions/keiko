import { Input } from '@keiko/ui-web/components/input'
import { SelectItem } from '@keiko/ui-web/components/select'
import { useState } from 'react'
import { useDevice } from '@/shared/hooks/device/useDevice'
import { reportFailure } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'
import { useQuery } from '@/shared/hooks/read/useQuery'
import { Confirm } from '@/shared/ui/dialogs/Confirm'
import { useLongChanges } from '@/shared/hooks/useLongChanges'
import { TextLink } from '@/shared/ui/buttons/TextLink'
import { FormDialog } from '@/shared/ui/dialogs/FormDialog'
import { NameDialog } from '@/shared/ui/dialogs/NameDialog'
import { NullableSelect } from '@/shared/ui/forms/NullableSelect'
import { PresetDialog } from '@/features/decks'

export function PresetPicker({ deckId, presetId }: { deckId: string; presetId: string | null }) {
  const t = useT()
  const { bus } = useDevice()
  const long = useLongChanges()
  const presets = useQuery('preset.list', undefined)
  const preset = presets?.find((p) => p.id === presetId)
  const [open, setOpen] = useState<'edit' | 'new' | 'rename' | 'delete' | null>(null)
  const [name, setName] = useState('')
  /** Chosen on open, so a retry after a cancelled assignment reuses the preset. */
  const [newPresetId, setNewPresetId] = useState('')
  const fail = (error: unknown) => reportFailure(t, error)
  return (
    <div className="flex flex-col gap-2">
      <NullableSelect
        value={presetId}
        none={t('decks.noPreset')}
        onChange={(id) => void long.run('deck.preset.set', { deckId, presetId: id }).catch(fail)}
      >
        {(presets ?? []).map((p) => (
          <SelectItem key={p.id} value={p.id}>
            <span dir="auto">{p.name}</span>
            <span className="text-ink-4">· {t('decks.presetDecks', { count: p.decks })}</span>
          </SelectItem>
        ))}
      </NullableSelect>
      <div className="flex flex-wrap justify-center gap-x-3 gap-y-1">
        {preset && (
          <>
            <TextLink onClick={() => setOpen('edit')}>{t('decks.editPreset')}</TextLink>
            <TextLink onClick={() => setOpen('rename')}>{t('decks.rename')}</TextLink>
            <TextLink tone="danger" onClick={() => setOpen('delete')}>
              {t('decks.delete')}
            </TextLink>
          </>
        )}
        <TextLink
          onClick={() => {
            setName('')
            setNewPresetId(crypto.randomUUID())
            setOpen('new')
          }}
        >
          {t('decks.newPreset')}
        </TextLink>
      </div>
      {preset && (
        <PresetDialog presetId={preset.id} open={open === 'edit'} onClose={() => setOpen(null)} />
      )}
      {preset && (
        <NameDialog
          title={t('decks.renamePreset')}
          initial={preset.name}
          submitLabel={t('decks.rename')}
          open={open === 'rename'}
          onClose={() => setOpen(null)}
          onSubmit={(next) => bus.execute('preset.rename', { presetId: preset.id, name: next })}
        />
      )}
      {preset && (
        <Confirm
          open={open === 'delete'}
          onOpenChange={(on) => !on && setOpen(null)}
          title={t('decks.deletePresetTitle', { preset: preset.name })}
          body={t('decks.deletePresetBody', { count: preset.decks })}
          action={t('decks.delete')}
          destructive
          onConfirm={() =>
            void long.run('preset.delete', { presetId: preset.id }, { confirmed: true }).catch(fail)
          }
        />
      )}
      <FormDialog
        open={open === 'new'}
        onClose={() => setOpen(null)}
        title={t('decks.newPreset')}
        description={t('decks.newPresetBody')}
        width="sm"
        gap="4"
        submitLabel={t('decks.createPreset')}
        submitDisabled={!name.trim()}
        onSubmit={() =>
          void bus
            .execute('preset.create', { name: name.trim(), presetId: newPresetId })
            .then(({ presetId: id }) => long.run('deck.preset.set', { deckId, presetId: id }))
            // Cancelled: the preset exists but the deck doesn't use it yet, so it stays open.
            .then((assigned) => assigned && setOpen(null))
            .catch(fail)
        }
      >
        <Input
          dir="auto"
          autoFocus
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </FormDialog>
    </div>
  )
}
