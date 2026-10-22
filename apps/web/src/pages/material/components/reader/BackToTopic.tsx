import { BackLink } from '@/shared/ui/page/BackLink'
import { PhoneBar } from '@/shared/ui/PhoneBar'
import { useRun } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'
import { usePhone } from '@/shared/hooks/usePhone'

export function BackToTopic({ topicId }: { topicId: string }) {
  const t = useT()
  const run = useRun()
  const phone = usePhone()
  const back = () => run('nav.topic.open', { topicId })
  return phone ? (
    <PhoneBar back={{ label: t('screen.topic'), onBack: back }} />
  ) : (
    <BackLink label={t('screen.topic')} onBack={back} />
  )
}
