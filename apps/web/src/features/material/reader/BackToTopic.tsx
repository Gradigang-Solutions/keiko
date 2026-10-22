import { BackLink } from '@/components/page/BackLink'
import { PhoneBar } from '@/components/PhoneBar'
import { useRun } from '@/lib/errors'
import { useT } from '@/lib/language'
import { usePhone } from '@/lib/phone'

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
