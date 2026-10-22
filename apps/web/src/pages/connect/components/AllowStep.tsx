import { isUnnamed } from '@keiko/commands'
import { Button } from '@keiko/ui-web/components/button'
import { BookOpen, Inbox } from 'lucide-react'
import type { ReactNode } from 'react'
import { IconTile } from '@/shared/ui/controls/IconTile'
import { Section } from '@/shared/ui/panel/Section'
import { useT } from '@/shared/hooks/i18n/useT'
import { Avatar } from '@/features/account'
import type { Connect, ConnectStep } from '../hooks/useConnect'

export function AllowStep({
  state,
  connect,
}: {
  state: Extract<ConnectStep, { step: 'allow' }>
  connect: Connect
}) {
  const t = useT()
  const { app, account, others } = state
  const { busy } = connect
  return (
    <div className="flex flex-col gap-5">
      <Section title={t('connect.account')} heading="label">
        <div className="flex items-center gap-2.5 rounded-xl border border-line-soft px-3 py-2.5">
          <Avatar name={account.name} image={account.image} />
          <span className="flex min-w-0 flex-col">
            <span dir="auto" className="truncate text-body font-medium">
              {isUnnamed(account) ? t('connect.yourAccount') : account.name}
            </span>
            {account.email && (
              <span dir="ltr" className="truncate text-start text-ui text-ink-3">
                {account.email}
              </span>
            )}
          </span>
        </div>
        {others.map((session) => (
          <button
            key={session.token}
            type="button"
            disabled={busy}
            className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-start text-body text-ink-3 hover:bg-pane"
            onClick={() => connect.switchTo(session)}
          >
            <Avatar name={session.account.name} image={session.account.image} />
            <span dir="auto" className="truncate">
              {isUnnamed(session.account)
                ? t('connect.useAnother')
                : t('connect.useInstead', { name: session.account.name })}
            </span>
          </button>
        ))}
      </Section>
      <ul className="flex flex-col gap-3.5">
        <Permission icon={<BookOpen className="size-4" />}>{t('connect.read')}</Permission>
        <Permission icon={<Inbox className="size-4" />}>
          {t('connect.propose', { app: app.name })}
        </Permission>
      </ul>
      <div className="flex flex-col gap-2">
        <Button size="xl" disabled={busy} onClick={() => connect.answer(app, true)}>
          {t('connect.allow')}
        </Button>
        <Button
          variant="ghost"
          className="h-[42px] rounded-lg"
          disabled={busy}
          onClick={() => connect.answer(app, false)}
        >
          {t('dialog.cancel')}
        </Button>
      </div>
    </div>
  )
}

function Permission({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <li className="flex gap-3 text-body text-ink-2">
      <IconTile icon={icon} />
      <span className="pt-1.5">{children}</span>
    </li>
  )
}
