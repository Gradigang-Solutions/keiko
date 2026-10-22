import { Button } from '@keiko/ui-web/components/button'
import { useState } from 'react'
import { Confirm } from '@/components/dialogs/Confirm'
import { SettingRow } from '@/components/settings/SettingRow'
import { SettingsGroup } from '@/components/settings/SettingsGroup'
import { useDevice } from '@/lib/device/DeviceContext'
import { reportFailure } from '@/lib/device/errors'
import { useFormat } from '@/lib/i18n/useFormat'
import { useT } from '@/lib/i18n/useT'
import { useNoteTypeDraft } from '../NoteTypeDraft'

/** Delete the note type, once no note uses it. */
export function DeleteSection() {
  const t = useT()
  const format = useFormat()
  const { bus } = useDevice()
  const { type } = useNoteTypeDraft()
  const [confirming, setConfirming] = useState(false)
  const remove = async () => {
    try {
      await bus.execute('noteType.delete', { noteTypeId: type.id }, { confirmed: true })
      await bus.execute('nav.settings.open', { section: 'noteTypes' })
      setConfirming(false)
    } catch (error) {
      reportFailure(t, error)
    }
  }
  return (
    <>
      <SettingsGroup title={t('settings.group.danger')} tone="danger">
        <SettingRow
          label={t('noteTypes.delete')}
          description={
            type.notes > 0
              ? t('noteTypes.deleteInUse', { count: type.notes, shown: format.number(type.notes) })
              : t('noteTypes.deleteBody')
          }
        >
          <Button
            variant="dangerOutline"
            size="sm"
            disabled={type.notes > 0}
            onClick={() => setConfirming(true)}
          >
            {t('noteTypes.deleteAction')}
          </Button>
        </SettingRow>
      </SettingsGroup>
      {confirming && (
        <Confirm
          title={t('noteTypes.deleteTitle', { name: type.name })}
          body={t('noteTypes.deleteConfirmBody')}
          action={t('noteTypes.delete')}
          onOpenChange={(open) => !open && setConfirming(false)}
          destructive
          stay
          onConfirm={() => void remove()}
        />
      )}
    </>
  )
}
