import { useCanGoBack, useRouter } from '@tanstack/react-router'
import { ArrowLeft } from 'lucide-react'
import { IconButton } from '@/shared/ui/buttons/IconButton'
import { LogoMark } from '@/shared/ui/page/LogoMark'
import { usePhoneBar } from '@/shared/hooks/screen/usePhoneBar'
import { AccountStatus } from '@/features/account'
import { useT } from '@/shared/hooks/i18n/useT'

export function PhoneTopBar() {
  const t = useT()
  const router = useRouter()
  const canGoBack = useCanGoBack()
  const { back, title, actions, fill, hidden } = usePhoneBar()
  if (hidden) return null
  if (fill) return <header className="flex h-14 shrink-0 items-center gap-3 px-4">{fill}</header>
  if (back)
    return (
      <header className="flex h-14 shrink-0 items-center gap-2.5 px-4">
        <IconButton
          label={t('shell.back')}
          shape="round"
          tone="normal"
          onClick={canGoBack ? () => router.history.back() : back.onBack}
        >
          <ArrowLeft className="size-5.5 rtl:-scale-x-100" />
        </IconButton>
        <BarTitle title={title ?? back.label} />
        {actions && <div className="ms-auto flex shrink-0 items-center gap-3">{actions}</div>}
      </header>
    )
  return (
    <header className="flex h-14 shrink-0 items-center gap-3 px-4">
      <div className="flex min-w-0 items-center gap-2.5">
        <LogoMark size="md" />
        <BarTitle title={title ?? 'Keiko'} />
      </div>
      <div className="ms-auto flex shrink-0 items-center gap-3">
        {actions}
        <AccountStatus variant="avatar" />
      </div>
    </header>
  )
}

function BarTitle({ title }: { title: string }) {
  return (
    <h1
      dir="auto"
      className="min-w-0 overflow-x-clip font-serif text-xl leading-none font-medium tracking-heading text-ellipsis whitespace-nowrap [text-box:trim-both_cap_alphabetic]"
    >
      {title}
    </h1>
  )
}
