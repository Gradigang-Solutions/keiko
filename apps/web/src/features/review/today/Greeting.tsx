import { useDevice } from '@/lib/device/DeviceContext'
import { useFormat } from '@/lib/i18n/useFormat'
import { useT } from '@/lib/i18n/useT'
import { useMinute } from '@/lib/read/useMinute'
import { useQueries } from '@/lib/read/useQueries'
import { useQuery } from '@/lib/read/useQuery'
import { PageHeader } from '@/components/page/PageHeader'
import { Pending } from '@/components/panel/Pending'

/** Home's head: the date, a greeting by the time of day, and what's due across how many decks. */
export function Greeting() {
  const t = useT()
  const format = useFormat()
  const { library } = useDevice()
  const minute = useMinute()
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
  const time = hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening'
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
      overline={format.day(today.day, { weekday: 'short', day: 'numeric', month: 'long' })}
      title={empty ? t('home.welcome', { name }) : t('home.greeting', { time, name })}
      lead={lead}
    />
  )
}
