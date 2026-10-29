import type { MessageKey } from '@keiko/i18n'
import { Button } from '@keiko/ui-web/components/button'
import { cn } from '@keiko/ui-web/lib/utils'
import { BellOff } from 'lucide-react'
import { useReminderState, type ReminderState } from '@/features/reminders'
import { useT } from '@/shared/hooks/i18n/useT'

type Blocked = Exclude<ReminderState, 'ready'>

// Amber when the fix is in the user's hands, quiet when it isn't.
const yours: ReadonlySet<Blocked> = new Set(['needsPermission', 'denied', 'needsHomeScreen'])

const texts: Record<Blocked, { title: MessageKey; body: MessageKey }> = {
  needsPermission: {
    title: 'settings.reminders.needsPermission.title',
    body: 'settings.reminders.needsPermission',
  },
  denied: { title: 'settings.reminders.denied.title', body: 'settings.reminders.denied' },
  needsHomeScreen: {
    title: 'settings.reminders.needsHomeScreen.title',
    body: 'settings.reminders.needsHomeScreen',
  },
  unsupported: {
    title: 'settings.reminders.unsupported.title',
    body: 'settings.reminders.unsupported',
  },
  noServer: { title: 'settings.reminders.noServer.title', body: 'settings.reminders.noServer' },
  noAccount: { title: 'settings.reminders.noAccount.title', body: 'settings.reminders.noAccount' },
}

/** Heads the reminders while something stands between this device and them. */
export function RemindersNotice() {
  const t = useT()
  const { state, allow } = useReminderState()
  if (!state || state === 'ready') return null
  const warn = yours.has(state)
  return (
    <div
      role="status"
      className={cn(
        'flex flex-wrap items-center gap-x-4 gap-y-3 border-b border-line-soft px-4 py-3.5 sm:px-5',
        warn && 'bg-warn-tint',
      )}
    >
      <div className="flex min-w-0 flex-[1_1_240px] items-start gap-3">
        <BellOff
          aria-hidden
          className={cn('mt-0.5 size-4.5 shrink-0', warn ? 'text-amber' : 'text-ink-4')}
        />
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="text-body font-medium text-ink-1">{t(texts[state].title)}</span>
          <span className="text-ui text-ink-2">{t(texts[state].body)}</span>
        </div>
      </div>
      {state === 'needsPermission' && (
        <Button size="sm" className="ms-auto" onClick={() => void allow()}>
          {t('settings.reminders.allow')}
        </Button>
      )}
    </div>
  )
}
