import { effectiveDeckSettings, sameJson, SCHEDULER_DEFAULTS } from '@keiko/core'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@keiko/ui-web/components/alert-dialog'
import { Button } from '@keiko/ui-web/components/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@keiko/ui-web/components/dialog'
import { Kbd } from '@keiko/ui-web/components/kbd'
import { TriangleAlert } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useDevice } from '@/lib/deviceContext'
import { reportFailure } from '@/lib/errors'
import { useT } from '@/lib/language'
import { useQuery } from '@/lib/read'
import { RECALCULATE_ASK, useLongChanges } from '@/components/LongChange'
import { type Own, type StudyKey, StudySettings } from './StudySettings'

/**
 * A preset's own settings, over the Review settings, as a form: edits stay here until Save sends
 * them in one `preset.update` (one recalculation for several scheduling edits), changing every
 * deck using it. An edit that recalculates many cards says so above the buttons; Save is then the
 * confirmation, and shows its progress. Cancel or Esc drops the edits; closing otherwise with
 * edits asks first.
 */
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
  const long = useLongChanges()
  const preset = useQuery('preset.get', open ? { presetId } : null)
  const settings = useQuery('settings.get', {}, [], true)
  const defaults = settings && {
    scheduler: settings['review.scheduler'] as 'fsrs' | 'sm2',
    desiredRetention: settings['review.retention'] as number,
    learningSteps: settings['review.learningSteps'] as string[],
    maxInterval: settings['review.maxInterval'] as number,
    dayStart: settings['general.dayStart'] as string,
  }
  const [draft, setDraft] = useState<Own>({})
  const [discarding, setDiscarding] = useState(false)
  const [saving, setSaving] = useState(false)
  // Each time it opens, from what the preset holds.
  useEffect(() => {
    if (open) setDraft({})
  }, [open, presetId])
  const own = preset ? ({ ...(preset.settings as Own), ...draft } as Own) : null
  /** The edits that differ from what the preset holds: what Save sends. */
  const edits = Object.fromEntries(
    Object.entries(draft).filter(([key, value]) =>
      preset ? !sameJson(value ?? null, (preset.settings as Own)[key as StudyKey] ?? null) : false,
    ),
  )
  const edited = Object.keys(edits).length > 0
  const reach = useQuery(
    'review.reschedule.count',
    edited ? { commandId: 'preset.update', params: { presetId, ...edits } } : null,
  )
  const warn = reach !== undefined && reach.cards >= RECALCULATE_ASK
  // What a deck using only this preset gets: the preset's values, else the Review settings.
  const effective =
    preset && own && defaults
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
          new Map([[presetId, { ...preset, settings: own } as never]]),
        )
      : null
  const save = () => {
    if (!edited) {
      onClose()
      return
    }
    const params = { presetId, ...edits }
    setSaving(true)
    // Closed first: a long save's progress shows in its own dialog.
    onClose()
    ;(warn && reach
      ? long.runShown('preset.update', params, reach)
      : bus.execute('preset.update', params)
    )
      .catch((error: unknown) => reportFailure(t, error))
      .finally(() => setSaving(false))
  }
  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(on) => {
          // Esc: the edits go, as with Cancel.
          if (!on) onClose()
        }}
      >
        <DialogContent
          showCloseButton={false}
          className="max-h-[85vh] overflow-y-auto sm:max-w-lg"
          onInteractOutside={(event) => {
            if (!edited) return
            event.preventDefault()
            setDiscarding(true)
          }}
        >
          <DialogHeader>
            <DialogTitle dir="auto">{preset?.name ?? ''}</DialogTitle>
            <DialogDescription>
              {t('decks.presetBody', { count: preset?.deckIds.length ?? 0 })}
            </DialogDescription>
          </DialogHeader>
          {preset && effective && own && (
            <StudySettings
              effective={effective}
              own={own}
              onSet={(key, value) => setDraft((now) => ({ ...now, [key]: value }))}
            />
          )}
          {warn && (
            <p
              role="status"
              className="flex items-start gap-2 rounded-lg bg-amber/10 px-3 py-2 text-[12.5px] text-ink-2"
            >
              <TriangleAlert className="mt-0.5 size-3.5 shrink-0 text-amber" />
              {t('recalculate.warning', { cards: reach.cards, decks: reach.decks })}
            </p>
          )}
          <DialogFooter>
            <Button variant="ghost" onClick={onClose}>
              {t('dialog.cancel')}
              <Kbd>Esc</Kbd>
            </Button>
            <Button disabled={!edited || saving} onClick={save}>
              {t('decks.savePreset')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <AlertDialog open={discarding} onOpenChange={setDiscarding}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('decks.discardTitle')}</AlertDialogTitle>
            <AlertDialogDescription>{t('decks.discardBody')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('decks.keepEditing')}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-red text-on-red hover:bg-red/90"
              onClick={() => {
                setDiscarding(false)
                onClose()
              }}
            >
              {t('decks.discard')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
