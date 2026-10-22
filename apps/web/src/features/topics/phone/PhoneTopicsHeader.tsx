import { Plus } from 'lucide-react'
import { IconButton } from '@/components/buttons/IconButton'
import { PageHeader } from '@/components/page/PageHeader'
import { useRun } from '@/lib/device/errors'
import { useT } from '@/lib/i18n/useT'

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
