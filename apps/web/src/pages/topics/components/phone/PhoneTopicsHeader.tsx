import { Plus } from 'lucide-react'
import { IconButton } from '@/shared/ui/buttons/IconButton'
import { PageHeader } from '@/shared/ui/page/PageHeader'
import { useRun } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'

export function PhoneTopicsHeader() {
  const t = useT()
  const run = useRun()
  return (
    <PageHeader
      title={t('screen.topics')}
      aside={
        <IconButton
          label={t('newTopic.title')}
          size="lg"
          shape="round"
          tone="normal"
          onClick={() => run('ui.newTopic.open')}
        >
          <Plus className="size-5" />
        </IconButton>
      }
    />
  )
}
