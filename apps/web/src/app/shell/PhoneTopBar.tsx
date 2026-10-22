import { Plus, Search } from 'lucide-react'
import { IconButton } from '@/shared/ui/buttons/IconButton'
import { BackLink } from '@/shared/ui/page/BackLink'
import { usePhoneBar } from '@/shared/hooks/screen/usePhoneBar'
import { useT } from '@/shared/hooks/i18n/useT'
import { AccountStatus } from '@/features/account'
import { useRun } from '@/shared/hooks/device/useRun'

export function PhoneTopBar() {
  const { back, actions } = usePhoneBar()
  return (
    <header className="flex h-11 shrink-0 items-center gap-3 px-4">
      {back && <BackLink label={back.label} onBack={back.onBack} className="self-center" />}
      {actions ?? <BarActions />}
    </header>
  )
}

function BarActions() {
  const t = useT()
  const run = useRun()
  return (
    <div className="ms-auto flex shrink-0 items-center gap-3">
      <IconButton
        label={t('search.title')}
        shape="round"
        tone="normal"
        onClick={() => run('ui.search.open')}
      >
        <Search className="size-[18px]" />
      </IconButton>
      <button
        type="button"
        aria-label={t('shell.newCard')}
        className="flex size-8 items-center justify-center rounded-full text-brand-text hover:bg-pane"
        onClick={() => run('ui.newCard.open')}
      >
        <Plus className="size-5" />
      </button>
      <AccountStatus variant="avatar" />
    </div>
  )
}
