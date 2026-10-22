import { Toaster } from '@keiko/ui-web/components/sonner'
import { usePhone } from '@/shared/hooks/usePhone'
import { useTheme } from '@/theme/theme'
import { NameStepDialog, RecoveryKeyDialog } from '@/features/account'
import { ActivityCue } from './ActivityCue'
import { UndoToasts } from './UndoToasts'

export function Notices() {
  const theme = useTheme()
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
