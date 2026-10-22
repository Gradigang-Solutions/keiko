import { useT } from '@/lib/i18n/useT'
import { SettingRow } from '@/components/settings/SettingRow'
import { SettingSegmented } from '@/components/settings/SettingSegmented'
import { SettingSwitch } from '@/components/settings/SettingSwitch'
import { SettingsGroup } from '@/components/settings/SettingsGroup'
import { useSetting } from '@/components/settings/useSetting'
import { ThemePicker } from './ThemePicker'

export function AppearanceSettings() {
  const t = useT()
  const [size, setSize] = useSetting('appearance.cardTextSize')
  return (
    <>
      <SettingsGroup title={t('settings.group.theme')}>
        <ThemePicker />
      </SettingsGroup>
      <SettingsGroup title={t('settings.group.reading')} caption={t('settings.group.readingBody')}>
        <SettingRow label={t('settings.cardTextSize')} htmlFor="setting-size" stacked>
          <div className="flex w-full flex-col gap-3">
            <div className="flex items-center gap-3">
              <span aria-hidden className="font-serif text-ui text-ink-3">
                A
              </span>
              <input
                id="setting-size"
                type="range"
                min={-2}
                max={3}
                step={1}
                value={size ?? 0}
                className="flex-1 accent-brand"
                onChange={(event) => setSize(Number(event.target.value))}
              />
              <span aria-hidden className="font-serif text-title text-ink-3">
                A
              </span>
            </div>
            <p className="card-text rounded-lg border border-line px-5 py-4 leading-[1.35] text-ink-1 [--card-size:22px]">
              {t('settings.cardTextSample')}
            </p>
          </div>
        </SettingRow>
        <SettingRow label={t('settings.cardFont')} description={t('settings.cardFontBody')}>
          <SettingSegmented setting="appearance.cardFont" label={t('settings.cardFont')} />
        </SettingRow>
      </SettingsGroup>
      <SettingsGroup title={t('settings.group.interface')}>
        <SettingRow label={t('settings.density')} description={t('settings.densityBody')}>
          <SettingSegmented setting="appearance.density" label={t('settings.density')} />
        </SettingRow>
        <SettingRow
          label={t('settings.reduceMotion')}
          description={t('settings.reduceMotionBody')}
          htmlFor="setting-motion"
        >
          <SettingSwitch id="setting-motion" setting="appearance.reduceMotion" />
        </SettingRow>
      </SettingsGroup>
    </>
  )
}
