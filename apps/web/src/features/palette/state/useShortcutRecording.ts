import { CommandError, type CommandListItem } from '@keiko/commands'
import { toast } from '@keiko/ui-web/components/sonner'
import { useDevice } from '@/lib/device/DeviceContext'
import { reportFailure } from '@/lib/device/errors'
import { useT } from '@/lib/i18n/useT'
import { useKeyRecorder } from '@/lib/keys/useKeyRecorder'

/** Records the next keys as the shortcut of the command being recorded, or resets it. */
export function useShortcutRecording(
  recording: CommandListItem | null,
  open: boolean,
  {
    commands,
    titleOf,
    back,
    close,
  }: {
    commands: readonly CommandListItem[] | undefined
    titleOf: (item: CommandListItem) => string
    back: () => void
    close: () => void
  },
) {
  const t = useT()
  const { bus } = useDevice()
  const save = (item: CommandListItem, work: Promise<unknown>) =>
    work
      .then(() => {
        toast.success(t('palette.shortcutSaved', { command: titleOf(item) }))
        close()
      })
      .catch((error: unknown) => {
        const other =
          error instanceof CommandError && error.data?.['conflictWith']
            ? commands?.find((c) => c.id === error.data!['conflictWith'])
            : undefined
        if (other) toast.error(t('palette.shortcutTaken', { command: titleOf(other) }))
        else reportFailure(t, error)
      })
  useKeyRecorder(recording !== null && open, {
    cancel: back,
    reset: () =>
      recording && save(recording, bus.execute('shortcut.reset', { commandId: recording.id })),
    keys: (keys) =>
      recording &&
      save(recording, bus.execute('shortcut.update', { commandId: recording.id, keys })),
  })
}
