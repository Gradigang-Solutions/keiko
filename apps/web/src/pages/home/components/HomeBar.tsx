import { SyncButton } from '@/features/account'
import { PhoneBar } from '@/shared/ui/PhoneBar'

export function HomeBar() {
  return <PhoneBar actions={<SyncButton />} />
}
