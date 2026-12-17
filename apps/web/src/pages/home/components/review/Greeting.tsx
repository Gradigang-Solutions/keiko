import { useDevice } from '@/shared/hooks/device/useDevice'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import { useMinute } from '@/shared/hooks/read/useMinute'
import { usePhone } from '@/shared/hooks/usePhone'
import { useQueries } from '@/shared/hooks/read/useQueries'
import { useQuery } from '@/shared/hooks/read/useQuery'
import { PageHeader } from '@/shared/ui/page/PageHeader'
import { Pending } from '@/shared/ui/panel/Pending'

export function Greeting() {
  const t = useT()
  const format = useFormat()
  const { library } = useDevice()
  const minute = useMinute()
  const phone = usePhone()
  const read = useQueries(
    async (ask) => ({ name: (await ask('account.get'))?.name ?? null }),
    [],
    [],
    'home.greeting',
  )
  const today = useQuery('review.today.get', undefined, [minute], true)
  const queue = useQuery('review.queue.get', {}, [minute], true)
  const decks = useQuery('deck.list', { today: true }, [minute], true)
  if (!read || !today || !decks) return <Pending height={86} />
  const empty = decks.every((deck) => deck.total === 0)
  const due = decks.filter((deck) => (deck.today?.total ?? 0) > 0).length
  const hour = new Date().getHours()
  const time = hour < 5 ? 'night' : hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening'
  const name = read.name || library.profile?.name || 'none'
  const lead = empty
    ? t('home.emptyLead')
    : queue
      ? queue.total > 0
        ? t('home.summary', { reviews: queue.total, decks: due, minutes: queue.estimatedMinutes })
        : t('home.summaryNothing')
      : null
  return (
    <PageHeader
      size={phone ? 'compact' : 'page'}
      overline={format.day(today.day, { weekday: 'short', day: 'numeric', month: 'long' })}
      title={
        empty
          ? t('home.welcome', { name })
          : time === 'night'
            ? t('home.greetingNight', { name })
            : t('home.greeting', { time, name })
      }
      lead={lead}
    />
  )
}
