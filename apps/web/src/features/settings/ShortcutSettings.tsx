import { CommandError, type CommandListItem } from '@keiko/commands'
import type { MessageKey } from '@keiko/i18n'
import { Button } from '@keiko/ui-web/components/button'
import { Kbd } from '@keiko/ui-web/components/kbd'
import { isApple } from '@keiko/ui-web/components/shortcut'
import { Info, RotateCcw } from 'lucide-react'
import { useRef, useState } from 'react'
import { useUiAction } from '@/lib/device/uiActions'
import { useDevice } from '@/lib/device/DeviceContext'
import { reportFailure, useRun } from '@/lib/device/errors'
import { useT } from '@/lib/i18n/useT'
import { useQueries } from '@/lib/read/useQueries'
import { ShortcutRow } from './ShortcutRow'
import { useKeyRecorder } from '@/lib/keys/useKeyRecorder'
import { useCommandTitle } from '@/lib/i18n/useCommandTitle'
import { SettingsGroup } from '@/components/settings/SettingsGroup'
import { Notice } from '@/components/feedback/Notice'
import { FilterField } from '@/components/forms/FilterField'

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

/** The shortcuts section: each command with keys, grouped by where it works, and a filter. */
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

  const commandTitle = useCommandTitle()
  const titleOf = (command: Pick<CommandListItem, 'id' | 'title'>) =>
    commandTitle(command.id, command.title)

  useKeyRecorder(recording !== null, {
    cancel: () => setRecording(null),
    keys: (keys) => {
      const commandId = recording
      if (!commandId) return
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
    },
  })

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
    <>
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
              <ShortcutRow
                key={command.id}
                command={command}
                title={titleOf(command)}
                custom={read.custom.has(command.id)}
                recording={recording === command.id}
                refusal={refusal?.commandId === command.id ? refusal.message : undefined}
                onRecord={() => {
                  setRefusal(null)
                  setRecording(recording === command.id ? null : command.id)
                }}
              />
            ))}
          </SettingsGroup>
        )
      })}
    </>
  )
}
