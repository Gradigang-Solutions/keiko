import { Button } from '@keiko/ui-web/components/button'
import { Plus } from 'lucide-react'
import { PageHeader } from '@/components/page/PageHeader'
import { useRun } from '@/lib/device/errors'
import { useT } from '@/lib/i18n/useT'

/** The phone's chat list title, with New chat. */
export function ChatsHeader() {
  const t = useT()
  const run = useRun()
  return (
    <PageHeader
      title={t('screen.ai')}
      actions={
        <Button
          size="sm"
          variant="outline"
          onClick={() => run('nav.ai.open', { chatId: crypto.randomUUID() })}
        >
          <Plus />
          {t('ask.newChat')}
        </Button>
      }
    />
  )
}
