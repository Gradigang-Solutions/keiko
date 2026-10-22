import type { InterfaceLanguage } from '@keiko/core'
import { directionOf, messagesOf, resolveLanguage, type LanguageSetting } from '@keiko/i18n'
import { DirectionProvider } from '@keiko/ui-web/components/direction'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { IntlProvider } from 'react-intl'
import { useSettingValue } from '@/shared/hooks/read/useSettingValue'

function usePreferredLanguages(): readonly string[] {
  const [languages, setLanguages] = useState(() => navigator.languages)
  useEffect(() => {
    const onChange = () => setLanguages(navigator.languages)
    window.addEventListener('languagechange', onChange)
    return () => window.removeEventListener('languagechange', onChange)
  }, [])
  return languages
}

export function LanguageProvider({
  setting,
  children,
}: {
  setting: LanguageSetting
  children: ReactNode
}) {
  const preferred = usePreferredLanguages()
  const language: InterfaceLanguage = resolveLanguage(setting, preferred)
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
