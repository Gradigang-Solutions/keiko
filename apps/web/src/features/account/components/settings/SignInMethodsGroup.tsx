import { toast } from '@keiko/ui-web/components/sonner'
import { KeyRound } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Confirm } from '@/shared/ui/dialogs/Confirm'
import { NameDialog } from '@/shared/ui/dialogs/NameDialog'
import { IconTile } from '@/shared/ui/controls/IconTile'
import { EmptyNote } from '@/shared/ui/feedback/EmptyNote'
import { ItemRow } from '@/shared/ui/rows/ItemRow'
import { SettingsGroup } from '@/shared/ui/SettingsGroup'
import { useDevice } from '@/shared/hooks/device/useDevice'
import { reportFailure } from '@/shared/hooks/device/useRun'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import { useMinute } from '@/shared/hooks/read/useMinute'
import { useServiceQuery } from '@/shared/hooks/read/useServiceQuery'
import type { Provider } from '@/shared/lib/account/auth/authClient'
import { shell } from '@/shared/lib/native/shell'
import { metaLine } from '@/shared/lib/metaLine'
import { useFreshSignIn } from '../../hooks/useFreshSignIn'
import { linkFailure } from '../../lib/signInMethods'
import { providerNames, providerStyle } from '../signIn/providers'
import { AddInBrowserRow } from './AddInBrowserRow'
import { AddSignInRow } from './AddSignInRow'
import { SignInMethodMenu } from './SignInMethodMenu'

/** What a passkey made at sign-up is called: it says nothing, so it isn't shown. */
const UNNAMED_PASSKEY = 'Keiko'

export function SignInMethodsGroup() {
  const t = useT()
  const format = useFormat()
  const device = useDevice()
  const minute = useMinute()
  const fresh = useFreshSignIn()
  const app = shell()
  const { data: methods, failed, reload } = useServiceQuery('account.signInMethod.list', undefined)
  const [removing, setRemoving] = useState<{ id: string; label: string } | null>(null)
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null)
  useLinkFailure()
  const remove = (id: string) =>
    fresh
      .run(() => device.bus.execute('account.signInMethod.remove', { id }, { confirmed: true }))
      .then(reload)
      .catch((error: unknown) => reportFailure(t, error))
  return (
    <SettingsGroup title={t('settings.group.signIn')}>
      {failed && (
        <EmptyNote align="start" inset>
          {t('settings.signInOffline')}
        </EmptyNote>
      )}
      {methods?.map((method) => {
        const provider = method.kind in providerStyle ? (method.kind as Provider) : null
        const Icon = provider ? providerStyle[provider].icon : KeyRound
        const label = provider ? providerNames[provider] : t('settings.passkey')
        const name = method.name === UNNAMED_PASSKEY ? null : method.name
        return (
          <ItemRow
            key={method.id}
            icon={<IconTile icon={<Icon />} />}
            title={name ?? label}
            meta={metaLine([
              name && label,
              t('settings.signInAdded', { when: format.ago(method.addedAt, minute * 60_000) }),
            ])}
            end={
              <SignInMethodMenu
                onRename={
                  method.kind === 'passkey'
                    ? () => setRenaming({ id: method.id, name: name ?? '' })
                    : undefined
                }
                onRemove={
                  methods.length > 1
                    ? () => setRemoving({ id: method.id, label: name ?? label })
                    : undefined
                }
              />
            }
          />
        )
      })}
      {methods && app && <AddInBrowserRow app={app} onReturn={reload} />}
      {methods && !app && (
        <AddSignInRow linked={methods.map((method) => method.kind)} onAdded={reload} />
      )}
      <NameDialog
        open={renaming !== null}
        title={t('settings.renamePasskey')}
        label={t('settings.passkeyName')}
        initial={renaming?.name ?? ''}
        submitLabel={t('settings.rename')}
        onClose={() => setRenaming(null)}
        onSubmit={(newName) =>
          device.bus
            .execute('account.passkey.rename', { id: renaming?.id ?? '', name: newName })
            .then(reload)
        }
      />
      <Confirm
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
        title={t('settings.removeSignInTitle', { method: removing?.label ?? '' })}
        body={t('settings.removeSignInBody')}
        action={t('settings.remove')}
        destructive
        onConfirm={() => removing && void remove(removing.id)}
      />
      {fresh.dialog}
    </SettingsGroup>
  )
}

/** A provider that couldn't be linked comes back with Better Auth's error code. */
function useLinkFailure() {
  const t = useT()
  useEffect(() => {
    const code = linkFailure(location.search)
    if (!code) return
    history.replaceState(history.state, '', location.pathname)
    toast.error(
      code === 'account_already_linked_to_different_user'
        ? t('settings.linkTaken')
        : code === 'email_not_verified'
          ? t('settings.linkUnverified')
          : t('settings.linkFailed'),
    )
  }, [t])
}
