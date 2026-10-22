import { useT } from '@/lib/i18n/useT'
import { SettingRow } from '@/components/settings/SettingRow'
import { Choice } from '@/components/settings/Choice'
import { SettingChoice } from '@/components/settings/SettingChoice'
import { SettingSwitch } from '@/components/settings/SettingSwitch'
import { SettingsGroup } from '@/components/settings/SettingsGroup'
import { useSetting } from '@/components/settings/useSetting'

const HOURS = Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, '0')}:00`)

export function GeneralSettings() {
  const t = useT()
  const [dayStart, setDayStart] = useSetting('general.dayStart')
  return (
    <>
      <SettingsGroup title={t('settings.group.language')}>
        <SettingRow
          label={t('settings.language')}
          description={t('settings.languageBody')}
          htmlFor="setting-language"
        >
          <SettingChoice id="setting-language" setting="general.language" />
        </SettingRow>
        <SettingRow
          label={t('settings.weekStart')}
          description={t('settings.weekStartBody')}
          htmlFor="setting-week"
        >
          <SettingChoice id="setting-week" setting="general.weekStart" />
        </SettingRow>
        <SettingRow
          label={t('settings.dayStart')}
          description={t('settings.dayStartBody')}
          htmlFor="setting-day"
        >
          <Choice
            id="setting-day"
            mono
            value={dayStart}
            onChange={setDayStart}
            options={(dayStart && !HOURS.includes(dayStart) ? [dayStart, ...HOURS] : HOURS).map(
              (h) => ({ value: h, label: h }),
            )}
          />
        </SettingRow>
      </SettingsGroup>
      <SettingsGroup title={t('settings.group.startup')}>
        <SettingRow
          label={t('settings.startScreen')}
          description={t('settings.startScreenBody')}
          htmlFor="setting-start"
        >
          <SettingChoice id="setting-start" setting="general.startScreen" />
        </SettingRow>
        <SettingRow
          label={t('settings.resumeSession')}
          description={t('settings.resumeSessionBody')}
          htmlFor="setting-resume"
        >
          <SettingSwitch id="setting-resume" setting="general.resumeSession" />
        </SettingRow>
      </SettingsGroup>
    </>
  )
}
