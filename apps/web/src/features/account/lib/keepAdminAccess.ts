import type { WebDevice } from '@/shared/lib/device'
import { saveView } from '@/shared/lib/screen/views'

export async function keepAdminAccess({ bus }: WebDevice, userId: string): Promise<void> {
  saveView('admin.access', { userId, admin: await bus.query('admin.access.get') })
}
