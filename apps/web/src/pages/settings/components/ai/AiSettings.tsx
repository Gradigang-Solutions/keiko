import { Button } from '@keiko/ui-web/components/button'
import { Switch } from '@keiko/ui-web/components/switch'
import { Lock } from 'lucide-react'
import { useState } from 'react'
import { Confirm } from '@/shared/ui/dialogs/Confirm'
import { SettingRow } from '@/shared/ui/SettingRow'
import { SettingNumber } from '../SettingNumber'
import { SettingsGroup } from '@/shared/ui/SettingsGroup'
import { useSetting } from '../../hooks/useSetting'
import { useServiceQuery } from '@/shared/hooks/read/useServiceQuery'
import { useRun } from '@/shared/hooks/device/useRun'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import { settingDefault } from '@/shared/hooks/read/useSettingValue'
import { McpInstead } from './McpInstead'
import { ModelsGroup } from './ModelsGroup'
import { ProviderRow } from './ProviderRow'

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

function useAiService() {
  const [chosen] = useSetting('ai.model')
  const providers = useServiceQuery('ai.provider.list', undefined)
  const models = useServiceQuery('ai.model.list', undefined, [JSON.stringify(chosen ?? null)])
  const usage = useServiceQuery('ai.usage.get', { days: 30 })
  return {
    connections: providers.data,
    models: models.data,
    usage: usage.data,
    reload: () => {
      providers.reload()
      models.reload()
      usage.reload()
    },
  }
}
