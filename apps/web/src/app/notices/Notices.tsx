import { Toaster } from '@keiko/ui-web/components/sonner'
import { usePhone } from '@/lib/screen/usePhone'
import { useTheme } from '@/theme/theme'
import { NameStepDialog, RecoveryKeyDialog } from '@/features/account'
import { ActivityCue } from './ActivityCue'
import { UndoToasts } from './UndoToasts'

export function Notices() {
  const theme = useTheme()
  // On a phone, toasts come in at the top, clear of the bottom bars.
  const phone = usePhone()
  return (
    <>
      <UndoToasts />
      <RecoveryKeyDialog />
      <NameStepDialog />
      <ActivityCue />
      <Toaster theme={theme} position={phone ? 'top-center' : 'bottom-right'} />
    </>
  )
}
