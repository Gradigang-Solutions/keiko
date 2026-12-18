import { Input } from '@keiko/ui-web/components/input'
import { useState } from 'react'
import { Segmented } from '@/shared/ui/controls/Segmented'
import { FormDialog } from '@/shared/ui/dialogs/FormDialog'
import { FormField } from '@/shared/ui/forms/FormField'
import { useDevice } from '@/shared/hooks/device/useDevice'
import { reportFailure } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'

const DAY = 86_400_000
const expiries = { day: DAY, week: 7 * DAY, month: 30 * DAY, never: null } as const
type Expiry = keyof typeof expiries

export function InviteDialog({
  open,
  onClose,
  onCreated,
}: {
  open: boolean
  onClose: () => void
  onCreated: () => void
}) {
  const t = useT()
  const { bus } = useDevice()
  const [label, setLabel] = useState('')
  const [uses, setUses] = useState('1')
  const [expiry, setExpiry] = useState<Expiry>('week')
  const maxUses = Number.parseInt(uses, 10)
  const valid = label.trim() !== '' && maxUses >= 1 && maxUses <= 10_000
  const create = () => {
    const lasts = expiries[expiry]
    bus
      .execute('admin.invite.create', {
        label: label.trim(),
        maxUses,
        expiresAt: lasts === null ? null : Date.now() + lasts,
      })
      .then(() => {
        setLabel('')
        setUses('1')
        onCreated()
      })
      .catch((error: unknown) => reportFailure(t, error))
  }
  return (
    <FormDialog
      open={open}
      onClose={onClose}
      title={t('admin.newInvite')}
      submitLabel={t('admin.createInvite')}
      submitDisabled={!valid}
      onSubmit={create}
    >
      <FormField label={t('admin.inviteLabel')} htmlFor="invite-label">
        <Input
          id="invite-label"
          value={label}
          maxLength={100}
          onChange={(e) => setLabel(e.target.value)}
        />
      </FormField>
      <FormField label={t('admin.inviteMaxUses')} htmlFor="invite-uses">
        <Input
          id="invite-uses"
          type="number"
          min={1}
          max={10_000}
          value={uses}
          onChange={(e) => setUses(e.target.value)}
        />
      </FormField>
      <FormField label={t('admin.inviteExpiry')}>
        <Segmented<Expiry>
          label={t('admin.inviteExpiry')}
          value={expiry}
          options={(Object.keys(expiries) as Expiry[]).map((value) => ({
            value,
            label: t(`admin.expiry.${value}`),
          }))}
          onChange={setExpiry}
        />
      </FormField>
    </FormDialog>
  )
}
