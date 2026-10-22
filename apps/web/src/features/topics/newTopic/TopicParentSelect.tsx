import { SelectItem } from '@keiko/ui-web/components/select'
import { FormField } from '@/components/forms/FormField'
import { NullableSelect } from '@/components/forms/select/NullableSelect'
import { useT } from '@/lib/i18n/useT'

export function TopicParentSelect({
  topics,
  value,
  onChange,
}: {
  topics: readonly { id: string; path: string }[]
  value: string | null
  onChange: (parentId: string | null) => void
}) {
  const t = useT()
  return (
    <FormField htmlFor="new-topic-parent" label={t('newTopic.parent')}>
      <NullableSelect
        id="new-topic-parent"
        mono
        value={value}
        none={t('newTopic.noParent')}
        onChange={onChange}
      >
        {topics.map((topic) => (
          <SelectItem key={topic.id} value={topic.id}>
            <span dir="auto" className="font-mono text-ui">
              {topic.path}
            </span>
          </SelectItem>
        ))}
      </NullableSelect>
    </FormField>
  )
}
