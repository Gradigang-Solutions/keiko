import type { SettingKey, SettingValue } from '@keiko/commands'
import { interfaceLanguages } from '@keiko/core'
import { useIntl } from 'react-intl'
import { useT } from '@/lib/i18n/useT'

type Options<K extends SettingKey> = readonly { value: SettingValue<K> & string; label: string }[]

/** The choices of the settings that offer a few, named in the interface's language. */
export type SettingOptions = {
  [
    K in
      | 'general.language'
      | 'general.weekStart'
      | 'general.startScreen'
      | 'review.scheduler'
      | 'appearance.cardFont'
      | 'appearance.density'
  ]: Options<K>
}

/** A language in its own words, as its speakers look for it. */
function ownName(language: string): string {
  const name = new Intl.DisplayNames([language], { type: 'language' }).of(language) ?? language
  return name.charAt(0).toLocaleUpperCase(language) + name.slice(1)
}

export function useSettingOptions(): SettingOptions {
  const t = useT()
  const intl = useIntl()
  // 2024-01-01 was a Monday.
  const dayName = (offset: number) =>
    intl.formatDate(Date.UTC(2024, 0, 1 + offset), { weekday: 'long', timeZone: 'UTC' })
  return {
    'general.language': [
      { value: 'system', label: t('settings.system') },
      ...interfaceLanguages.map((language) => ({ value: language, label: ownName(language) })),
    ],
    'general.weekStart': [
      { value: 'monday', label: dayName(0) },
      { value: 'sunday', label: dayName(6) },
      { value: 'saturday', label: dayName(5) },
    ],
    'general.startScreen': [
      { value: 'home', label: t('screen.home') },
      { value: 'decks', label: t('screen.decks') },
      { value: 'topics', label: t('screen.topics') },
      { value: 'lastScreen', label: t('settings.lastScreen') },
    ],
    'review.scheduler': [
      { value: 'fsrs', label: 'FSRS' },
      { value: 'sm2', label: 'SM-2' },
    ],
    'appearance.cardFont': [
      { value: 'serif', label: t('settings.font.serif') },
      { value: 'sans', label: t('settings.font.sans') },
    ],
    'appearance.density': [
      { value: 'comfortable', label: t('settings.density.comfortable') },
      { value: 'compact', label: t('settings.density.compact') },
    ],
  }
}
