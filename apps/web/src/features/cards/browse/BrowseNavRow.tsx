import { Search } from 'lucide-react'
import { useFormat } from '@/lib/format'
import { useT } from '@/lib/language'
import { useQuery } from '@/lib/read'
import { LinkRow } from '@/components/rows/LinkRow'

/** More's Browse row, with the number of cards. */
export function BrowseNavRow() {
  const t = useT()
  const format = useFormat()
  const cards = useQuery('card.count', { query: '' })
  return (
    <LinkRow
      icon={<Search />}
      label={t('more.browse')}
      command={['nav.browse.open']}
      valueTone="count"
      {...(cards === undefined ? {} : { value: format.number(cards) })}
    />
  )
}
