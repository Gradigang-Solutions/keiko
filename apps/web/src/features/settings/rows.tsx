import {
  type CommandMap,
  settingCommandId,
  type SettingKey,
  type SettingValue,
} from '@keiko/commands'
import { cn } from '@keiko/ui-web/lib/utils'
import { createContext, useContext, type ReactNode } from 'react'
import { reportFailure } from '@/lib/errors'
import { useT } from '@/lib/language'
import { usePhone } from '@/lib/phone'
import { useSettingValue } from '@/lib/read'
import { useLongChanges } from '@/components/LongChange'
import { PageHeader } from '@/components/page/PageHeader'

type SettingParams<K extends SettingKey> = CommandMap[`settings.${K}.set`]['params']

export function useSetting<K extends SettingKey>(
  key: K,
): [SettingValue<K> | undefined, (value: SettingParams<K>['value']) => void] {
  const t = useT()
  const long = useLongChanges()
  const value = useSettingValue(key)
  const set = (next: SettingParams<K>['value']) => {
    long
      .run(settingCommandId(key), { value: next })
      .catch((error: unknown) => reportFailure(t, error))
  }
  return [value, set]
}

export const SettingsMenu = createContext<ReactNode>(null)

export function SettingsPage({
  title,
  wide = false,
  children,
}: {
  title: string
  wide?: boolean
  children: ReactNode
}) {
  const phone = usePhone()
  const menu = useContext(SettingsMenu)
  const header = <PageHeader title={title} />
  // Level with the first group on every page, and in view as the page scrolls.
  if (menu && !phone)
    return (
      <div className="flex flex-col gap-7">
        <div className={cn('ps-[232px]', !wide && 'max-w-[992px]')}>{header}</div>
        <div className="flex items-start gap-8">
          <div className="sticky top-7 w-[200px] shrink-0">{menu}</div>
          <div className={cn('flex min-w-0 flex-1 flex-col gap-7', !wide && 'max-w-reading')}>
            {children}
          </div>
        </div>
      </div>
    )
  return (
    <div className={cn('flex flex-col gap-7', !wide && 'max-w-reading')}>
      {!phone && header}
      {children}
    </div>
  )
}
