import { Button } from '@keiko/ui-web/components/button'
import { useState } from 'react'
import { Confirm } from '@/shared/ui/dialogs/Confirm'
import { SettingRow } from '@/shared/ui/SettingRow'
import { SettingsGroup } from '@/shared/ui/SettingsGroup'
import { useDevice } from '@/shared/hooks/device/useDevice'
import { reportFailure } from '@/shared/hooks/device/useRun'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import { useNoteTypeDraft } from '../NoteTypeDraft'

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
