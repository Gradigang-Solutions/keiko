import { Button } from '@keiko/ui-web/components/button'
import { Plus } from 'lucide-react'
import { PageHeader } from '@/shared/ui/page/PageHeader'
import { useRun } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'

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
