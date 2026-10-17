import { CommandError, type CommandListItem } from '@keiko/commands'
import type { MessageKey } from '@keiko/i18n'
import { Button } from '@keiko/ui-web/components/button'
import { Kbd } from '@keiko/ui-web/components/kbd'
import { isApple, Shortcut } from '@keiko/ui-web/components/shortcut'
import { Info, Pencil, RotateCcw, Search } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useUiAction } from '@/lib/actions'
import { useDevice } from '@/lib/deviceContext'
import { reportFailure } from '@/lib/errors'
import { useT } from '@/lib/language'
import { useQueries } from '@/lib/read'
import { keysOf } from '@/lib/shortcuts'
import { Group, SettingsPage } from './rows'

/** Where a binding works, in the order the page lists them. */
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

/**
 * Keyboard shortcuts (08f): every command with a key, by where it works. The pencil records a
 * new combination (Esc cancels); one another command uses on the same screen is refused, with
 * its name. A changed one shows Custom and can be reset.
 */
export function ShortcutSettings() {
  const t = useT()
  const { bus } = useDevice()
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

  // While recording, the next key press is the new combination: nothing else acts on it.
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
      // A modifier alone: wait for the key it goes with.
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
    <SettingsPage title={t('settings.shortcuts')} subtitle={t('shortcuts.body')}>
      {inTab && tabKeys && (
        <p className="flex items-start gap-2.5 rounded-lg border border-line bg-pane px-3.5 py-2.5 text-[13px] text-ink-2">
          <Info className="mt-0.5 size-4 shrink-0 text-ink-4" />
          {t('shortcuts.inTab', {
            first: isApple ? '⌘1' : 'Ctrl+1',
            last: isApple ? '⌘5' : 'Ctrl+5',
          })}
        </p>
      )}
      <div className="flex items-center gap-3">
        <label className="flex h-10 flex-1 items-center gap-2 rounded-lg border border-line bg-surface px-3">
          <Search className="size-4 text-ink-4" />
          <input
            ref={input}
            dir="auto"
            value={filter}
            placeholder={t('shortcuts.filter')}
            className="min-w-0 flex-1 bg-transparent text-[13.5px] outline-none placeholder:text-ink-4"
            onChange={(event) => setFilter(event.target.value)}
          />
          <Kbd>/</Kbd>
        </label>
        {read.custom.size > 0 && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => void bus.execute('shortcut.reset', {}).catch(console.error)}
          >
            <RotateCcw />
            {t('shortcuts.resetAll')}
          </Button>
        )}
      </div>
      {scopes.map(({ scope, title }) => {
        const rows = bound.filter((command) => (command.keysScope ?? 'global') === scope)
        if (rows.length === 0) return null
        return (
          <Group key={scope} title={t(title)}>
            {rows.map((command) => (
              <div
                key={command.id}
                className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 border-b border-line-soft px-4 py-2 last:border-b-0 sm:px-5"
              >
                <span className="text-[14px] text-ink-1">{titleOf(command)}</span>
                {read.custom.has(command.id) && (
                  <span className="text-[12px] font-medium text-brand-text">
                    {t('shortcuts.custom')}
                  </span>
                )}
                {refusal?.commandId === command.id && (
                  <span role="alert" className="text-[12px] text-red">
                    {refusal.message}
                  </span>
                )}
                <span className="ms-auto flex items-center gap-1.5">
                  {recording === command.id ? (
                    <span className="rounded-md border border-dashed border-brand px-2 py-0.5 text-[12px] text-brand-text">
                      {t('shortcuts.pressKeys')}
                    </span>
                  ) : (
                    <Shortcut keys={command.keys!} />
                  )}
                  {read.custom.has(command.id) && (
                    <button
                      type="button"
                      aria-label={t('shortcuts.reset', { command: titleOf(command) })}
                      title={t('shortcuts.reset', { command: titleOf(command) })}
                      className="flex size-7 items-center justify-center rounded-md text-ink-4 hover:bg-pane hover:text-ink-1"
                      onClick={() =>
                        void bus
                          .execute('shortcut.reset', { commandId: command.id })
                          .catch((error: unknown) => reportFailure(t, error))
                      }
                    >
                      <RotateCcw className="size-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label={t('shortcuts.record', { command: titleOf(command) })}
                    aria-pressed={recording === command.id}
                    title={t('shortcuts.record', { command: titleOf(command) })}
                    className="flex size-7 items-center justify-center rounded-md text-ink-4 hover:bg-pane hover:text-ink-1"
                    onClick={() => {
                      setRefusal(null)
                      setRecording(recording === command.id ? null : command.id)
                    }}
                  >
                    <Pencil className="size-3.5" />
                  </button>
                </span>
              </div>
            ))}
          </Group>
        )
      })}
    </SettingsPage>
  )
}
