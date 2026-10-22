import type { Model } from '@keiko/ai'
import type { QueryMap } from '@keiko/commands'
import { SettingRow } from '@/components/settings/SettingRow'
import { Choice } from '@/components/settings/Choice'
import { SettingsGroup } from '@/components/settings/SettingsGroup'
import { useDevice } from '@/lib/device/DeviceContext'
import { reportFailure } from '@/lib/device/errors'
import { useT } from '@/lib/i18n/useT'

const kinds = [
  { feature: 'explain', label: 'settings.modelExplain', body: 'settings.modelExplainBody' },
  { feature: 'chat', label: 'settings.modelChat', body: 'settings.modelChatBody' },
  {
    feature: 'generation',
    label: 'settings.modelGeneration',
    body: 'settings.modelGenerationBody',
  },
] as const

/** The model each kind of AI work uses. */
export function ModelsGroup({
  models,
  onChange,
}: {
  models: QueryMap['ai.model.list']['result'] | undefined
  onChange: () => void
}) {
  const t = useT()
  const { bus } = useDevice()
  const setModel = (feature: (typeof kinds)[number]['feature'], model: string) =>
    void bus
      .execute('settings.ai.model.set', { value: { feature, model } })
      .then(onChange)
      .catch((error: unknown) => reportFailure(t, error))
  return (
    <SettingsGroup title={t('settings.group.models')} caption={t('settings.modelsBody')}>
      {kinds.map((kind) => (
        <SettingRow key={kind.feature} label={t(kind.label)} description={t(kind.body)}>
          {models && models.models.length > 0 ? (
            <Choice
              value={models.used[kind.feature] ?? undefined}
              options={models.models.map((model: Model) => ({
                value: model.id,
                label: model.name,
              }))}
              onChange={(model) => setModel(kind.feature, model)}
            />
          ) : (
            <span className="text-ui text-ink-4">{t('settings.providerNotConnected')}</span>
          )}
        </SettingRow>
      ))}
    </SettingsGroup>
  )
}
