import { useRef } from 'react'
import { useUiAction } from '@/shared/lib/device/uiActions'
import { useT } from '@/shared/hooks/i18n/useT'
import { CommandKeys } from '@/shared/ui/controls/CommandKeys'
import { FilterField } from '@/shared/ui/forms/FilterField'
import { useBrowse } from '../../hooks/state/useBrowse'

export function QueryField({ keyHint = false }: { keyHint?: boolean }) {
  const t = useT()
  const { typed, setTyped, settleQuery } = useBrowse()
  const input = useRef<HTMLInputElement>(null)
  useUiAction('pageFilter.focus', () => input.current?.focus())
  return (
    <FilterField
      inputRef={input}
      value={typed}
      onChange={setTyped}
      spellCheck={false}
      mono
      label={t('browse.query')}
      placeholder={t('browse.queryPlaceholder')}
      onKeyDown={(event) => {
        if (event.key === 'Enter') settleQuery()
        if (event.key === 'Escape') input.current?.blur()
      }}
      {...(keyHint ? { end: <CommandKeys id="ui.pageFilter.focus" /> } : {})}
    />
  )
}
