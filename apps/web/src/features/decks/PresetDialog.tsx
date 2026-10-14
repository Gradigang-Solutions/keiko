import { effectiveDeckSettings, SCHEDULER_DEFAULTS } from '@keiko/core'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@keiko/ui-web/components/dialog'
import { useDevice } from '@/lib/deviceContext'
import { reportFailure } from '@/lib/errors'
import { useT } from '@/lib/language'
import { useQuery, useRead } from '@/lib/read'
import { type Own, StudySettings } from './StudySettings'

/** A preset's own settings, over the Review settings; changing one changes every deck using it. */
export function PresetDialog({
  presetId,
  open,
  onClose,
}: {
  presetId: string
  open: boolean
  onClose: () => void
}) {
  const t = useT()
  const { bus } = useDevice()
  const preset = useQuery('preset.get', open ? { presetId } : null)
  const defaults = useRead(
    async ({ settings }) => ({
      scheduler: await settings.get('review.scheduler'),
      desiredRetention: await settings.get('review.retention'),
      learningSteps: await settings.get('review.learningSteps'),
      maxInterval: await settings.get('review.maxInterval'),
      dayStart: await settings.get('general.dayStart'),
    }),
    [],
  )
  // What a deck using only this preset gets: the preset's values, else the Review settings.
  const effective =
    preset && defaults
      ? effectiveDeckSettings(
          new Map([
            [
              'preset',
              {
                id: 'preset',
                deleted: false,
                name: '',
                color: 'blue',
                parentId: null,
                presetId,
                settings: { inheritFromParent: false },
                createdAt: 0,
              } as never,
            ],
          ]),
          'preset',
          { ...SCHEDULER_DEFAULTS, ...defaults },
          new Map([[presetId, preset as never]]),
        )
      : null
  return (
    <Dialog open={open} onOpenChange={(on) => !on && onClose()}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle dir="auto">{preset?.name ?? ''}</DialogTitle>
          <DialogDescription>
            {t('decks.presetBody', { count: preset?.deckIds.length ?? 0 })}
          </DialogDescription>
        </DialogHeader>
        {preset && effective && (
          <StudySettings
            effective={effective}
            own={preset.settings as Own}
            onSet={(key, value) =>
              void bus
                .execute('preset.update', { presetId, [key]: value })
                .catch((error: unknown) => reportFailure(t, error))
            }
          />
        )}
      </DialogContent>
    </Dialog>
  )
}
