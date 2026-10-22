import { Button } from '@keiko/ui-web/components/button'
import { ChevronRight, Plug } from 'lucide-react'
import { Panel } from '@/components/panel/Panel'
import { useAccount } from '@/lib/account/useAccount'
import { useRun } from '@/lib/device/errors'
import { useT } from '@/lib/i18n/useT'
import { useServiceQuery } from '@/lib/read/useServiceQuery'

/** Use your own AI through MCP instead, with this account's endpoint. */
export function McpInstead() {
  const t = useT()
  const run = useRun()
  const { signedIn } = useAccount()
  const endpoint = useServiceQuery('connection.list', signedIn ? undefined : null).data?.endpoint
  return (
    <Panel as="section" pad="normal" tone="brand">
      <div className="flex gap-3">
        <Plug aria-hidden className="mt-0.5 size-4 shrink-0 text-brand-text" />
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="text-body font-semibold text-ink-1">{t('settings.mcpInstead')}</h2>
          <p className="text-ui text-ink-2">{t('settings.mcpInsteadBody')}</p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 ps-7">
        {endpoint && (
          <code
            dir="ltr"
            className="min-w-0 truncate rounded-lg border border-line-soft bg-surface px-2.5 py-1.5 font-mono text-ui select-all"
          >
            {endpoint}
          </code>
        )}
        <Button
          variant="outline"
          size="sm"
          onClick={() => run('nav.settings.open', { section: 'connectedApps' })}
        >
          {t('settings.connectedApps')}
          <ChevronRight className="rtl:-scale-x-100" />
        </Button>
      </div>
    </Panel>
  )
}
