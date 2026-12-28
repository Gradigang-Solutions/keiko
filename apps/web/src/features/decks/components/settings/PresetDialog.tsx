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
import { useT } from '@/shared/hooks/i18n/useT'
import { isBack } from '@/shared/lib/native/back'
import { StudySettings } from './StudySettings'
import { usePresetDraft } from '../../hooks/usePresetDraft'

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
  const { preset, own, effective, inherited, edits, edited, reach, saving, set, save } =
    usePresetDraft({
      presetId,
      open,
      onClose,
    })
  const [discarding, setDiscarding] = useState(false)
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
          {effective && own && inherited && (
            <StudySettings
              effective={effective}
              own={own}
              inherited={inherited}
              edits={edits}
              onSet={set}
            />
          )}
          {reach && (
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
