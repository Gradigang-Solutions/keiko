import { Button } from '@keiko/ui-web/components/button'
import { EmptyState } from '@/components/feedback/EmptyState'
import { useRun } from '@/lib/device/errors'
import { useT } from '@/lib/i18n/useT'

/** AI is off, or has no provider, with a way to its settings; `screen` centres it on the screen. */
export function AiUnavailable({ off = true, screen = false }: { off?: boolean; screen?: boolean }) {
  const t = useT()
  const run = useRun()
  const state = (
    <EmptyState
      title={t(off ? 'ask.off' : 'ask.noProvider')}
      body={t(off ? 'ask.offBody' : 'ask.noProviderBody')}
      actions={
        <Button size="sm" onClick={() => run('nav.settings.open', { section: 'ai' })}>
          {t('ask.openSettings')}
        </Button>
      }
    />
  )
  if (!screen) return state
  return <div className="mx-auto flex w-full max-w-[520px] flex-1 items-center px-5">{state}</div>
}
