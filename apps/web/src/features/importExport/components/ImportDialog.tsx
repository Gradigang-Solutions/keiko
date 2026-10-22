import { Button } from '@keiko/ui-web/components/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@keiko/ui-web/components/dialog'
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerTitle,
} from '@keiko/ui-web/components/drawer'
import { DialogActions } from '@/shared/ui/dialogs/DialogActions'
import { useT } from '@/shared/hooks/i18n/useT'
import { usePhone } from '@/shared/hooks/usePhone'
import { ImportSteps } from './ImportSteps'
import { useImport } from '../hooks/useImport'

export function ImportDialog() {
  const t = useT()
  const phone = usePhone()
  const flow = useImport()
  const { step, running, close } = flow
  const Title = phone ? DrawerTitle : DialogTitle
  const Description = phone ? DrawerDescription : DialogDescription
  const body = (
    <>
      <DialogHeader>
        <Title>{t('import.title')}</Title>
        <Description>{t('import.body')}</Description>
      </DialogHeader>
      <ImportSteps flow={flow} />
      {step.kind === 'inspect' && (
        <DialogActions
          onCancel={close}
          action={t('import.chooseDecks')}
          onAction={() => flow.setStep({ ...step, kind: 'decks' })}
        />
      )}
      {step.kind === 'running' && (
        <DialogFooter>
          <Button variant="outline" onClick={flow.cancel}>
            {t('dialog.cancel')}
          </Button>
        </DialogFooter>
      )}
      {step.kind === 'failed' && (
        <DialogFooter>
          <Button variant="ghost" onClick={close}>
            {t('import.close')}
          </Button>
        </DialogFooter>
      )}
    </>
  )
  if (phone) {
    return (
      <Drawer open={flow.open} onOpenChange={(on) => !on && close()} dismissible={!running}>
        <DrawerContent>
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-hidden px-4 pt-2 pb-2">
            {body}
          </div>
        </DrawerContent>
      </Drawer>
    )
  }
  return (
    <Dialog open={flow.open} onOpenChange={(on) => !on && close()}>
      <DialogContent
        showCloseButton={!running}
        className="flex max-h-[90dvh] flex-col gap-4 overflow-hidden sm:max-w-review"
      >
        {body}
      </DialogContent>
    </Dialog>
  )
}
