import { ArrowLeft } from 'lucide-react'
import { IconButton } from '@/shared/ui/buttons/IconButton'
import { LogoMark } from '@/shared/ui/page/LogoMark'
import { BackLink } from '@/shared/ui/page/BackLink'
import { usePhoneBar } from '@/shared/hooks/screen/usePhoneBar'
import { AccountStatus } from '@/features/account'

export function PhoneTopBar() {
  const { back, title, actions, fill, hidden } = usePhoneBar()
  if (hidden) return null
  if (fill) return <header className="flex h-14 shrink-0 items-center gap-3 px-4">{fill}</header>
  if (back && title)
    return (
      <header className="flex h-14 shrink-0 items-center gap-2.5 px-4">
        <IconButton label={back.label} shape="round" tone="normal" onClick={back.onBack}>
          <ArrowLeft className="size-5.5 rtl:-scale-x-100" />
        </IconButton>
        <BarTitle title={title} />
        {actions && <div className="ms-auto flex shrink-0 items-center gap-3">{actions}</div>}
      </header>
    )
  return (
    <header className="flex h-14 shrink-0 items-center gap-3 px-4">
      {back ? (
        <BackLink label={back.label} onBack={back.onBack} className="self-center" />
      ) : (
        <div className="flex min-w-0 items-center gap-2.5">
          <LogoMark size="md" />
          <BarTitle title={title ?? 'Keiko'} />
        </div>
      )}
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
      className="font-serif text-xl leading-none font-medium tracking-heading [text-box:trim-both_cap_alphabetic]"
    >
      {title}
    </h1>
  )
}
