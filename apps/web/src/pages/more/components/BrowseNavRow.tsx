import { Search } from 'lucide-react'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import { useQuery } from '@/shared/hooks/read/useQuery'
import { LinkRow } from '@/shared/ui/rows/LinkRow'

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
