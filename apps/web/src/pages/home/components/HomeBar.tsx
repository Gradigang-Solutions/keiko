import { Search } from 'lucide-react'
import { SyncButton } from '@/features/account'
import { IconButton } from '@/shared/ui/buttons/IconButton'
import { PhoneBar } from '@/shared/ui/PhoneBar'
import { useRun } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'

export function HomeBar() {
  const t = useT()
  const run = useRun()
  return (
    <PhoneBar
      actions={
        <>
          <SyncButton />
          <IconButton
            label={t('search.title')}
            size="lg"
            shape="round"
            tone="normal"
            onClick={() => run('ui.search.open')}
          >
            <Search className="size-5.5" />
          </IconButton>
        </>
      }
    />
  )
}
