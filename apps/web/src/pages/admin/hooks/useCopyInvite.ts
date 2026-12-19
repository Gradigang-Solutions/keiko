import type { Invite } from '@keiko/data'
import { toast } from '@keiko/ui-web/components/sonner'
import { reportFailure } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'

export function useCopyInvite() {
  const t = useT()
  return async (invite: Invite, created = false) => {
    const link = new URL(`/join/${invite.code}`, location.origin).href
    try {
      await navigator.clipboard.writeText(link)
      toast.success(t(created ? 'admin.inviteCreatedCopied' : 'admin.inviteCopied'))
    } catch (error) {
      if (created) toast.success(t('admin.inviteCreated'))
      else reportFailure(t, error)
    }
  }
}
