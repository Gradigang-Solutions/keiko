import { Megaphone, X } from 'lucide-react'
import { useState } from 'react'
import { IconButton } from '@/shared/ui/buttons/IconButton'
import { Notice } from '@/shared/ui/feedback/Notice'
import { useT } from '@/shared/hooks/i18n/useT'
import { useMinute } from '@/shared/hooks/read/useMinute'
import { useServiceQuery } from '@/shared/hooks/read/useServiceQuery'

const DISMISSED = 'keiko:noticeDismissed'

export function ServerNotice() {
  const t = useT()
  const quarter = Math.floor(useMinute() / 15)
  const { data: notice } = useServiceQuery('server.notice.get', undefined, [quarter])
  const [dismissed, setDismissed] = useState(() => localStorage.getItem(DISMISSED))
  if (!notice || notice.text === dismissed) return null
  return (
    <Notice
      icon={<Megaphone />}
      className="mx-4 mt-3 sm:mx-7"
      action={
        <IconButton
          label={t('notice.dismiss')}
          size="sm"
          onClick={() => {
            localStorage.setItem(DISMISSED, notice.text)
            setDismissed(notice.text)
          }}
        >
          <X />
        </IconButton>
      }
    >
      <span dir="auto">{notice.text}</span>
    </Notice>
  )
}
