import type { Invite } from '@keiko/data'
import { Button } from '@keiko/ui-web/components/button'
import { Copy, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { IconButton } from '@/shared/ui/buttons/IconButton'
import { ShowMore } from '@/shared/ui/buttons/ShowMore'
import { Confirm } from '@/shared/ui/dialogs/Confirm'
import { EmptyNote } from '@/shared/ui/feedback/EmptyNote'
import { ItemRow } from '@/shared/ui/rows/ItemRow'
import { SettingsGroup } from '@/shared/ui/SettingsGroup'
import { useDevice } from '@/shared/hooks/device/useDevice'
import { reportFailure } from '@/shared/hooks/device/useRun'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import { useMinute } from '@/shared/hooks/read/useMinute'
import { metaLine } from '@/shared/lib/metaLine'
import { InviteDialog } from './InviteDialog'
import { useCopyInvite } from '../../hooks/useCopyInvite'

const SHOWN = 10

export function InvitesGroup({
  invites: all,
  onChange,
}: {
  invites: Invite[]
  onChange: () => void
}) {
  const t = useT()
  const format = useFormat()
  const { bus } = useDevice()
  const now = useMinute() * 60_000
  const [creating, setCreating] = useState(false)
  const [shown, setShown] = useState(SHOWN)
  const [clearing, setClearing] = useState(false)
  const reload = onChange
  const spent = (invite: Invite) =>
    invite.uses >= invite.maxUses || (invite.expiresAt !== null && invite.expiresAt <= now)
  const invites = all.toSorted((a, b) => Number(spent(a)) - Number(spent(b)))
  const used = invites.filter(spent).length
  const pages = {
    rows: invites.slice(0, shown),
    total: invites.length,
    more: invites.length > shown,
    showMore: () => setShown((count) => count + SHOWN),
  }
  const remove = (invite: Invite) =>
    bus
      .execute('admin.invite.delete', { id: invite.id })
      .then(reload)
      .catch((error: unknown) => reportFailure(t, error))
  const clear = () =>
    bus
      .execute('admin.invite.spent.delete', undefined, { confirmed: true })
      .then(reload)
      .catch((error: unknown) => reportFailure(t, error))
  const copy = useCopyInvite()
  return (
    <SettingsGroup
      title={t('admin.invites')}
      caption={t('admin.invitesInfo')}
      end={
        <span className="flex gap-2">
          {used > 0 && (
            <Button variant="ghost" size="sm" onClick={() => setClearing(true)}>
              {t('admin.deleteSpent')}
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={() => setCreating(true)}>
            {t('admin.newInvite')}
          </Button>
        </span>
      }
    >
      {invites.length === 0 && (
        <EmptyNote align="start" inset>
          {t('admin.noInvites')}
        </EmptyNote>
      )}
      {pages.rows.map((invite) => {
        const over = spent(invite)
        return (
          <ItemRow
            key={invite.id}
            title={invite.label}
            meta={metaLine([
              invite.code,
              invite.uses >= invite.maxUses
                ? t('admin.inviteUsed')
                : invite.expiresAt !== null && invite.expiresAt <= now
                  ? t('admin.inviteExpired')
                  : invite.expiresAt === null
                    ? t('admin.inviteNoExpiry')
                    : t('admin.inviteExpires', {
                        date: format.date(invite.expiresAt, { day: 'numeric', month: 'short' }),
                      }),
            ])}
            end={
              <span className="flex gap-1">
                {!over && (
                  <IconButton label={t('admin.copyLink')} onClick={() => void copy(invite)}>
                    <Copy />
                  </IconButton>
                )}
                <IconButton label={t('admin.deleteInvite')} onClick={() => void remove(invite)}>
                  <Trash2 />
                </IconButton>
              </span>
            }
          />
        )
      })}
      <ShowMore pages={pages} />
      <Confirm
        open={clearing}
        onOpenChange={setClearing}
        title={t('admin.confirm.deleteSpent', { count: used })}
        body={t('admin.confirm.deleteSpentBody')}
        action={t('admin.deleteSpent')}
        destructive
        onConfirm={() => void clear()}
      />
      <InviteDialog
        open={creating}
        onClose={() => setCreating(false)}
        onCreated={() => {
          setCreating(false)
          reload()
        }}
      />
    </SettingsGroup>
  )
}
