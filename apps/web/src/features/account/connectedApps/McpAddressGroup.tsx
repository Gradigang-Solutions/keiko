import { Button } from '@keiko/ui-web/components/button'
import { Check, Copy } from 'lucide-react'
import { useState } from 'react'
import { SettingRow } from '@/components/settings/SettingRow'
import { SettingsGroup } from '@/components/settings/SettingsGroup'
import { useT } from '@/lib/i18n/useT'

/** The address an app uses to reach this account, with copy. */
export function McpAddressGroup({
  endpoint,
  failed,
}: {
  endpoint: string | undefined
  failed: boolean
}) {
  const t = useT()
  const [copied, setCopied] = useState(false)
  return (
    <SettingsGroup title={t('settings.group.connect')}>
      <SettingRow
        label={t('settings.mcpAddress')}
        description={t('settings.mcpAddressBody')}
        stacked
      >
        {failed && <p className="text-ui text-ink-4">{t('settings.connectionsOffline')}</p>}
        {endpoint !== undefined && (
          <div className="flex w-full items-center gap-2">
            <code
              dir="ltr"
              className="min-w-0 flex-1 truncate rounded-lg border border-line-soft bg-pane px-3 py-2 font-mono text-ui"
            >
              {endpoint}
            </code>
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                void navigator.clipboard.writeText(endpoint).then(() => setCopied(true))
              }
            >
              {copied ? <Check /> : <Copy />}
              {copied ? t('settings.copied') : t('settings.copy')}
            </Button>
          </div>
        )}
      </SettingRow>
    </SettingsGroup>
  )
}
