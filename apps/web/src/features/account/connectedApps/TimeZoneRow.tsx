import { useMemo } from 'react'
import { SearchSelect } from '@/components/forms/select/SearchSelect'
import { SettingRow } from '@/components/settings/SettingRow'
import { useSetting } from '@/components/settings/useSetting'
import { useT } from '@/lib/i18n/useT'

const deviceZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone

const label = (zone: string) => zone.replaceAll('_', ' ')

const byName = (zone: string, search: string) =>
  label(zone).toLowerCase().includes(search.trim().toLowerCase()) ? 1 : 0

const zones = () => {
  const known = Intl.supportedValuesOf('timeZone')
  return ['UTC', ...known.filter((zone) => zone !== 'UTC')]
}

/** The time zone apps read dates in; this device's comes first. */
export function TimeZoneRow() {
  const t = useT()
  const [value, setValue] = useSetting('connectedApps.timeZone')
  const all = useMemo(zones, [])
  const here = deviceZone()
  return (
    <SettingRow
      label={t('setting.connectedApps.timeZone')}
      description={t('settings.connectedTimeBody')}
      htmlFor="connected-time-zone"
    >
      <SearchSelect
        id="connected-time-zone"
        value={value ?? undefined}
        disabled={value === undefined}
        trigger={
          <span dir="ltr" className="min-w-0 flex-1 truncate text-start">
            {value ? label(value) : t('settings.timeZoneUnset')}
          </span>
        }
        groups={[
          {
            items: [here, ...all.filter((zone) => zone !== here)].map((zone) => ({
              value: zone,
              content: (
                <>
                  <span dir="ltr" className="min-w-0 flex-1 truncate text-start">
                    {label(zone)}
                  </span>
                  {zone === here && (
                    <span className="text-caption text-ink-4">{t('settings.timeZoneHere')}</span>
                  )}
                </>
              ),
            })),
          },
        ]}
        placeholder={t('settings.timeZoneSearch')}
        empty={t('settings.timeZoneNone')}
        filter={byName}
        onSelect={setValue}
      />
    </SettingRow>
  )
}
