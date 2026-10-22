import { CommandError, type CommandListItem } from '@keiko/commands'
import type { MessageKey } from '@keiko/i18n'
import { Button } from '@keiko/ui-web/components/button'
import { Kbd } from '@keiko/ui-web/components/kbd'
import { isApple, Shortcut } from '@keiko/ui-web/components/shortcut'
import { Info, Pencil, RotateCcw } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useUiAction } from '@/lib/actions'
import { useDevice } from '@/lib/deviceContext'
import { reportFailure, useRun } from '@/lib/errors'
import { useT } from '@/lib/language'
import { useQueries } from '@/lib/read'
import { keysOf } from '@/lib/shortcuts'
import { SettingsPage } from './rows'
import { SettingsGroup } from '@/components/settings/SettingsGroup'
import { IconButton } from '@/components/buttons/IconButton'
import { Pill } from '@/components/controls/Pill'
import { Notice } from '@/components/feedback/Notice'
import { FilterField } from '@/components/forms/FilterField'
import { FormError } from '@/components/forms/FormError'
import { ItemRow } from '@/components/rows/ItemRow'

const scopes: { scope: string; title: MessageKey }[] = [
  { scope: 'global', title: 'shortcuts.global' },
  { scope: 'home', title: 'screen.home' },
  { scope: 'review', title: 'shortcuts.review' },
  { scope: 'cardForm', title: 'shortcuts.editing' },
  { scope: 'cardEditor', title: 'shortcuts.cardEditor' },
  { scope: 'browse', title: 'screen.browse' },
  { scope: 'documentViewer', title: 'shortcuts.documentViewer' },
  { scope: 'askAi', title: 'screen.ai' },
]

export function ShortcutSettings() {
  const t = useT()
  const { bus } = useDevice()
  const run = useRun()
  const read = useQueries(async (ask) => {
    const commands = await ask('command.list', {})
    const custom = new Set(commands.filter((c) => c.customKeys).map((c) => c.id))
    return { commands, custom }
  }, [])
  const [filter, setFilter] = useState('')
  const [recording, setRecording] = useState<string | null>(null)
  const [refusal, setRefusal] = useState<{ commandId: string; message: string } | null>(null)
  const input = useRef<HTMLInputElement>(null)
  useUiAction('pageFilter.focus', () => input.current?.focus())

  const titleOf = (command: Pick<CommandListItem, 'id' | 'title'>) => {
    const key = `command.${command.id}` as MessageKey
    const title = t(key)
    return title === key ? command.title : title
  }

  useEffect(() => {
    if (!recording) return
    const onKeyDown = (event: KeyboardEvent) => {
      event.preventDefault()
      event.stopPropagation()
      if (event.key === 'Escape') {
        setRecording(null)
        return
      }
      const keys = keysOf(event)
      if (!keys) return
      const commandId = recording
      setRecording(null)
      bus.execute('shortcut.update', { commandId, keys }).catch((error: unknown) => {
        if (error instanceof CommandError && error.data?.['conflictWith']) {
          const other = read?.commands.find((c) => c.id === error.data!['conflictWith'])
          setRefusal({
            commandId,
            message: t('shortcuts.taken', {
              keys,
              command: other ? titleOf(other) : error.data['conflictWith']!,
            }),
          })
        } else reportFailure(t, error)
      })
    }
    window.addEventListener('keydown', onKeyDown, { capture: true })
    return () => window.removeEventListener('keydown', onKeyDown, { capture: true })
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- the recording is what changes
  }, [recording])

  if (!read) return null
  const needle = filter.trim().toLowerCase()
  const bound = read.commands.filter(
    (command) =>
      command.keys &&
      (!needle || `${titleOf(command)} ${command.keys}`.toLowerCase().includes(needle)),
  )
  // In a browser tab (not the installed app), most browsers switch tabs on ⌘1–⌘9 first.
  const inTab = !window.matchMedia('(display-mode: standalone)').matches
  const tabKeys = read.commands.some(
    (command) =>
      (command.keysScope ?? 'global') === 'global' && /^Mod\+\d$/.test(command.keys ?? ''),
  )
  return (
    <SettingsPage title={t('settings.shortcuts')}>
      {inTab && tabKeys && (
        <Notice icon={<Info />}>
          {t('shortcuts.inTab', {
            first: isApple ? '⌘1' : 'Ctrl+1',
            last: isApple ? '⌘5' : 'Ctrl+5',
          })}
        </Notice>
      )}
      <div className="flex items-center gap-3">
        <FilterField
          className="flex-1"
          inputRef={input}
          value={filter}
          onChange={setFilter}
          label={t('shortcuts.filter')}
          placeholder={t('shortcuts.filter')}
          size="lg"
          end={<Kbd>/</Kbd>}
        />
        {read.custom.size > 0 && (
          <Button variant="outline" size="sm" onClick={() => run('shortcut.reset', {})}>
            <RotateCcw />
            {t('shortcuts.resetAll')}
          </Button>
        )}
      </div>
      {scopes.map(({ scope, title }) => {
        const rows = bound.filter((command) => (command.keysScope ?? 'global') === scope)
        if (rows.length === 0) return null
        return (
          <SettingsGroup key={scope} title={t(title)}>
            {rows.map((command) => (
              <ItemRow
                key={command.id}
                density="compact"
                title={titleOf(command)}
                badge={
                  read.custom.has(command.id) && <Pill tone="brand">{t('shortcuts.custom')}</Pill>
                }
                meta={refusal?.commandId === command.id && <FormError>{refusal.message}</FormError>}
                end={
                  <span className="flex items-center gap-1.5">
                    {recording === command.id ? (
                      <span className="rounded-md border border-dashed border-brand px-2 py-0.5 text-meta text-brand-text">
                        {t('shortcuts.pressKeys')}
                      </span>
                    ) : (
                      <Shortcut keys={command.keys!} />
                    )}
                    {read.custom.has(command.id) && (
                      <IconButton
                        label={t('shortcuts.reset', { command: titleOf(command) })}
                        size="sm"
                        inkOnHover
                        onClick={() => run('shortcut.reset', { commandId: command.id })}
                      >
                        <RotateCcw className="size-3.5" />
                      </IconButton>
                    )}
                    <IconButton
                      label={t('shortcuts.record', { command: titleOf(command) })}
                      size="sm"
                      inkOnHover
                      pressed={recording === command.id}
                      onClick={() => {
                        setRefusal(null)
                        setRecording(recording === command.id ? null : command.id)
                      }}
                    >
                      <Pencil className="size-3.5" />
                    </IconButton>
                  </span>
                }
              />
            ))}
          </SettingsGroup>
        )
      })}
    </SettingsPage>
  )
}
