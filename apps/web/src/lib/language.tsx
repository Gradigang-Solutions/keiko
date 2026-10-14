import type { InterfaceLanguage } from '@keiko/core'
import {
  directionOf,
  messagesOf,
  resolveLanguage,
  type LanguageSetting,
  type MessageKey,
} from '@keiko/i18n'
import { DirectionProvider } from '@keiko/ui-web/components/direction'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { IntlProvider, useIntl } from 'react-intl'
import { useRead } from './read'

/** The browser's preferred languages, followed as they change. */
function usePreferredLanguages(): readonly string[] {
  const [languages, setLanguages] = useState(() => navigator.languages)
  useEffect(() => {
    const onChange = () => setLanguages(navigator.languages)
    window.addEventListener('languagechange', onChange)
    return () => window.removeEventListener('languagechange', onChange)
  }, [])
  return languages
}

/**
 * The interface in `setting`'s language (`system`: the browser's), and its direction: the page's
 * `lang` and `dir` (fonts, mirrored layout), messages and formats, and Radix's direction.
 */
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

/** `LanguageProvider` on the `general.language` setting (`system` until it's read). */
export function LanguageFromSettings({ children }: { children: ReactNode }) {
  const setting = useRead(({ settings }) => settings.get('general.language'), [])
  return <LanguageProvider setting={setting ?? 'system'}>{children}</LanguageProvider>
}

/** A message of the interface language, by key. */
export function useT(): (key: MessageKey, values?: Record<string, string | number>) => string {
  const intl = useIntl()
  return (key, values) => intl.formatMessage({ id: key }, values)
}
