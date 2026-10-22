import { BackLink } from '@/components/page/BackLink'
import { PhoneBar } from '@/components/phoneBar/PhoneBar'
import { useRun } from '@/lib/device/errors'
import { useT } from '@/lib/i18n/useT'
import { usePhone } from '@/lib/screen/usePhone'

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
