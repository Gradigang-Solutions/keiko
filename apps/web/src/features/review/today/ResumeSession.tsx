import { Button } from '@keiko/ui-web/components/button'
import { useRouter } from '@tanstack/react-router'
import { useRun } from '@/lib/device/errors'
import { useT } from '@/lib/i18n/useT'
import { useMinute } from '@/lib/read/useMinute'
import { useQueries } from '@/lib/read/useQueries'
import { useQuery } from '@/lib/read/useQuery'
import { Banner } from '@/components/feedback/Banner'
import { reviewPath } from '../useStartReview'

/** Offers to go back to a session left open, when the setting asks for it. */
export function ResumeSession() {
  const t = useT()
  const run = useRun()
  const router = useRouter()
  const open = useResumable()
  if (!open) return null
  return (
    <Banner
      tone="brand"
      title={t('home.resumeTitle')}
      detail={t('home.resumeBody', { done: open.done, total: open.total })}
    >
      <Button onClick={() => void router.navigate({ href: reviewPath(open.sessionId) })}>
        {t('home.resume')}
      </Button>
      <Button variant="outline" onClick={() => run('review.end', { sessionId: open.sessionId })}>
        {t('home.endSession')}
      </Button>
    </Banner>
  )
}

function useResumable() {
  const minute = useMinute()
  const open = useQueries(
    async (ask) => {
      const settings = await ask('settings.get', {})
      if (!settings['general.resumeSession']) return null
      const session = await ask('review.session.state.get', {})
      return session?.inProgress ? session : null
    },
    [],
    [minute],
  )
  const current = useQuery('review.current.get', undefined, [minute])
  if (!open || current?.sessionId !== open.id || !current.cardId) return null
  return { sessionId: open.id, done: current.done, total: current.total }
}
