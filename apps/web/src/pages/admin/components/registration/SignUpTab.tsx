import { EmptyNote } from '@/shared/ui/feedback/EmptyNote'
import { Pending } from '@/shared/ui/panel/Pending'
import { useT } from '@/shared/hooks/i18n/useT'
import { useServiceQuery } from '@/shared/hooks/read/useServiceQuery'
import { InvitesGroup } from './InvitesGroup'
import { RegistrationGroup } from './RegistrationGroup'
import { SignUpMethodsGroup } from './SignUpMethodsGroup'

export function SignUpTab() {
  const t = useT()
  const { data, failed, reload } = useServiceQuery('admin.registration.get', undefined)
  if (failed) return <EmptyNote>{t('admin.unreachable')}</EmptyNote>
  if (!data) return <Pending height={320} />
  return (
    <>
      <RegistrationGroup registration={data} onChange={reload} />
      <SignUpMethodsGroup registration={data} onChange={reload} />
      {data.mode === 'invite' && <InvitesGroup invites={data.invites} onChange={reload} />}
    </>
  )
}
