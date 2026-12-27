import { RECALCULATE_ASK } from '@keiko/commands'
import { effectivePresetSettings } from '@keiko/core'
import { Confirm } from '@/shared/ui/dialogs/Confirm'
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
import { useState } from 'react'
import { useDevice } from '@/shared/hooks/device/useDevice'
import { reportFailure } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'
import { useQuery } from '@/shared/hooks/read/useQuery'
import { isBack } from '@/shared/lib/native/back'
import { useLongChanges } from '@/shared/hooks/useLongChanges'
import { StudySettings } from './StudySettings'
import { editedSettings, type Own } from '../../lib/settingsDraft'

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
  const [draft, setDraft] = useState<Own>({})
  const [discarding, setDiscarding] = useState(false)
  const [saving, setSaving] = useState(false)
  const opened = open ? presetId : null
  const [lastOpened, setLastOpened] = useState(opened)
  if (lastOpened !== opened) {
    setLastOpened(opened)
    if (opened) setDraft({})
  }
  const own = preset ? ({ ...(preset.settings as Own), ...draft } as Own) : null
  const edits = preset ? editedSettings(draft, preset.settings as Own) : {}
  const edited = Object.keys(edits).length > 0
  const reach = useQuery(
    'review.reschedule.count',
    edited ? { commandId: 'preset.update', params: { presetId, ...edits } } : null,
  )
  const warn = reach !== undefined && reach.cards >= RECALCULATE_ASK
  const effective =
    preset && own
      ? edited
        ? effectivePresetSettings(own, preset.defaults)
        : preset.effective
      : null
  const save = () => {
    if (!edited) {
      onClose()
      return
    }
    const params = { presetId, ...edits }
    setSaving(true)
    // Closed first: a long save shows its progress in its own dialog.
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
          if (!on) onClose()
        }}
      >
        <DialogContent
          showCloseButton={false}
          className="max-h-[85vh] overflow-y-auto sm:max-w-form"
          onEscapeKeyDown={(event) => {
            if (!edited || !isBack(event)) return
            event.preventDefault()
            setDiscarding(true)
          }}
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
              className="flex items-start gap-2 rounded-lg bg-amber/10 px-3 py-2 text-ui text-ink-2"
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
      <Confirm
        open={discarding}
        onOpenChange={setDiscarding}
        title={t('decks.discardTitle')}
        body={t('decks.discardBody')}
        action={t('decks.discard')}
        cancel={t('decks.keepEditing')}
        destructive
        onConfirm={() => {
          setDiscarding(false)
          onClose()
        }}
      />
    </>
  )
}
