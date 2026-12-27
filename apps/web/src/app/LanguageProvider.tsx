import type { InterfaceLanguage } from '@keiko/core'
import { directionOf, messagesOf, resolveLanguage, type LanguageSetting } from '@keiko/i18n'
import { DirectionProvider } from '@keiko/ui-web/components/direction'
import { useEffect, useMemo, useSyncExternalStore, type ReactNode } from 'react'
import { IntlProvider } from 'react-intl'
import { useSettingValue } from '@/shared/hooks/read/useSettingValue'

function onLanguageChange(listener: () => void) {
  window.addEventListener('languagechange', listener)
  return () => window.removeEventListener('languagechange', listener)
}

const useLanguage = (setting: LanguageSetting): InterfaceLanguage =>
  useSyncExternalStore(onLanguageChange, () => resolveLanguage(setting, navigator.languages))

export function LanguageProvider({
  setting,
  children,
}: {
  setting: LanguageSetting
  children: ReactNode
}) {
  const language = useLanguage(setting)
  const direction = directionOf(language)
  const messages = useMemo(() => messagesOf(language), [language])
  useEffect(() => {
    document.documentElement.lang = language
    document.documentElement.dir = direction
  }, [language, direction])
  return (
    <IntlProvider locale={language} defaultLocale="en" messages={messages}>
      <DirectionProvider dir={direction}>{children}</DirectionProvider>
    </IntlProvider>
  )
}

export function LanguageFromSettings({ children }: { children: ReactNode }) {
  const setting = useSettingValue('general.language')
  return <LanguageProvider setting={setting ?? 'system'}>{children}</LanguageProvider>
}
