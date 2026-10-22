import { Button } from '@keiko/ui-web/components/button'
import { Switch } from '@keiko/ui-web/components/switch'
import { Lock } from 'lucide-react'
import { useState } from 'react'
import { Confirm } from '@/components/dialogs/Confirm'
import { SettingRow } from '@/components/settings/SettingRow'
import { SettingNumber } from '@/components/settings/SettingNumber'
import { SettingsGroup } from '@/components/settings/SettingsGroup'
import { useSetting } from '@/components/settings/useSetting'
import { useRun } from '@/lib/device/errors'
import { useFormat } from '@/lib/i18n/useFormat'
import { useT } from '@/lib/i18n/useT'
import { settingDefault } from '@/lib/read/useSettingValue'
import { McpInstead } from './McpInstead'
import { ModelsGroup } from './ModelsGroup'
import { ProviderRow } from './ProviderRow'
import { useAiService } from './useAiService'

/** The AI settings section: on or off, providers, models, behaviour and usage. */
export function AiSettings() {
  const t = useT()
  const format = useFormat()
  const run = useRun()
  const [enabled, setEnabled] = useSetting('ai.enabled')
  const [asking, setAsking] = useState(false)
  const { connections, models, usage, reload } = useAiService()
  return (
    <>
      <McpInstead />
      <SettingsGroup title={t('settings.aiFeatures')}>
        <SettingRow
          label={t('settings.aiFeatures')}
          description={t('settings.aiFeaturesBody')}
          htmlFor="ai-enabled"
        >
          <Switch
            id="ai-enabled"
            checked={enabled ?? settingDefault('ai.enabled')}
            onCheckedChange={(on) => (on ? setAsking(true) : setEnabled(false))}
          />
        </SettingRow>
      </SettingsGroup>

      <SettingsGroup title={t('settings.group.providers')} caption={t('settings.providersBody')}>
        {(['anthropic', 'openai'] as const).map((provider) => (
          <ProviderRow
            key={provider}
            provider={provider}
            connection={connections?.find((c) => c.provider === provider) ?? null}
            onChange={reload}
          />
        ))}
      </SettingsGroup>

      <ModelsGroup models={models} onChange={reload} />

      <SettingsGroup title={t('settings.group.behaviour')}>
        <SettingRow
          label={t('settings.previewChanges')}
          description={t('settings.previewChangesBody')}
        >
          <span className="flex items-center gap-1.5 text-ui text-ink-3">
            <Lock className="size-3.5" />
            {t('settings.alwaysOn')}
          </span>
        </SettingRow>
        <SettingRow label={t('settings.stepLimit')} description={t('settings.stepLimitBody')}>
          <SettingNumber setting="ai.stepLimit" suffix={t('settings.steps')} />
        </SettingRow>
      </SettingsGroup>

      <SettingsGroup title={t('settings.group.usage')} caption={t('settings.usageBody')}>
        <SettingRow
          label={t('settings.usageLast30')}
          description={
            usage
              ? t('settings.usageSummary', {
                  requests: usage.requests,
                  input: format.number(usage.input),
                  output: format.number(usage.output),
                })
              : undefined
          }
        >
          <Button size="sm" variant="outline" onClick={() => run('nav.aiLog.open')}>
            {t('settings.viewLog')}
          </Button>
        </SettingRow>
      </SettingsGroup>

      <Confirm
        open={asking}
        onOpenChange={setAsking}
        title={t('settings.aiNoticeTitle')}
        body={t('settings.aiNotice')}
        action={t('settings.aiTurnOn')}
        onConfirm={() => setEnabled(true)}
      />
    </>
  )
}
