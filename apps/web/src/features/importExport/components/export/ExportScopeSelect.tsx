import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@keiko/ui-web/components/select'
import { useDeckOptions } from '@/shared/hooks/useDeckOptions'
import { useT } from '@/shared/hooks/i18n/useT'
import { useQuery } from '@/shared/hooks/read/useQuery'

export function ExportScopeSelect({
  value,
  onChange,
}: {
  value: string
  onChange: (value: string) => void
}) {
  const t = useT()
  const decks = useDeckOptions()
  const topics = useQuery('topic.list', { sort: 'name' })
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className="w-56" aria-label={t('settings.exportWhat')}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="all">{t('settings.exportEverything')}</SelectItem>
        {decks && decks.length > 0 && (
          <SelectGroup>
            <SelectLabel>{t('settings.exportDecks')}</SelectLabel>
            {decks.map((deck) => (
              <SelectItem key={deck.id} value={`deck:${deck.id}`}>
                <span dir="auto">{deck.path}</span>
              </SelectItem>
            ))}
          </SelectGroup>
        )}
        {topics && topics.length > 0 && (
          <SelectGroup>
            <SelectLabel>{t('settings.exportTopics')}</SelectLabel>
            {topics.map((topic) => (
              <SelectItem key={topic.id} value={`topic:${topic.id}`}>
                <span dir="auto" className="font-mono text-ui">
                  {topic.path}
                </span>
              </SelectItem>
            ))}
          </SelectGroup>
        )}
      </SelectContent>
    </Select>
  )
}
