import type { Invite } from '@keiko/data'
import { Button } from '@keiko/ui-web/components/button'
import { Copy, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { IconButton } from '@/shared/ui/buttons/IconButton'
import { EmptyNote } from '@/shared/ui/feedback/EmptyNote'
import { ItemRow } from '@/shared/ui/rows/ItemRow'
import { SettingsGroup } from '@/shared/ui/SettingsGroup'
import { useDevice } from '@/shared/hooks/device/useDevice'
import { reportFailure } from '@/shared/hooks/device/useRun'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import { useMinute } from '@/shared/hooks/read/useMinute'
import { useServiceQuery } from '@/shared/hooks/read/useServiceQuery'
import { metaLine } from '@/shared/lib/metaLine'
import { InviteDialog } from './InviteDialog'

export function InvitesGroup() {
  const t = useT()
  const format = useFormat()
  const { bus } = useDevice()
  const now = useMinute() * 60_000
  const [creating, setCreating] = useState(false)
  const { data, reload } = useServiceQuery('admin.registration.get', undefined)
  const invites = data?.invites ?? []
  const remove = (invite: Invite) =>
    bus
      .execute('admin.invite.delete', { id: invite.id })
      .then(reload)
      .catch((error: unknown) => reportFailure(t, error))
  const copy = (invite: Invite) =>
    navigator.clipboard
      .writeText(new URL(`/join/${invite.code}`, location.origin).href)
      .catch((error: unknown) => reportFailure(t, error))
  return (
    <SettingsGroup title={t('admin.invites')} caption={t('admin.invitesInfo')}>
      {invites.length === 0 && (
        <EmptyNote align="start" inset>
          {t('admin.noInvites')}
        </EmptyNote>
      )}
      {invites.map((invite) => {
        const spent =
          invite.uses >= invite.maxUses || (invite.expiresAt !== null && invite.expiresAt <= now)
        return (
          <ItemRow
            key={invite.id}
            title={invite.label}
            meta={metaLine([
              invite.code,
              t('admin.inviteUses', { uses: invite.uses, max: invite.maxUses }),
              spent
                ? t('admin.inviteSpent')
                : invite.expiresAt === null
                  ? t('admin.inviteNoExpiry')
                  : t('admin.inviteExpires', {
                      date: format.date(invite.expiresAt, { day: 'numeric', month: 'short' }),
                    }),
            ])}
            end={
              <span className="flex gap-1">
                {!spent && (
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
      <div className="px-4 py-3 sm:px-5">
        <Button variant="outline" size="sm" onClick={() => setCreating(true)}>
          {t('admin.newInvite')}
        </Button>
      </div>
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
