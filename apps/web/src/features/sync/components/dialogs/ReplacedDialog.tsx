import { ChoiceOption } from '@/shared/ui/dialogs/ChoiceOption'
import { RequiredDialog } from '@/shared/ui/dialogs/RequiredDialog'
import { useT } from '@/shared/hooks/i18n/useT'
import { useDrastic } from '../../hooks/useDrastic'

export function ReplacedDialog({ count, onClose }: { count: number; onClose: () => void }) {
  const t = useT()
  const drastic = useDrastic(onClose)
  const option = (
    word: 'discard' | 'overwrite',
    title: Parameters<typeof t>[0],
    hint: Parameters<typeof t>[0],
  ) => <ChoiceOption title={t(title)} hint={t(hint)} onSelect={() => drastic.ask(word)} />
  return (
    <RequiredDialog
      title={t('replaced.title')}
      description={t('replaced.body', { count })}
      choices={
        <>
          {option('discard', 'replaced.download', 'replaced.downloadHint')}
          {option('overwrite', 'replaced.upload', 'replaced.uploadHint')}
        </>
      }
    >
      {drastic.dialog}
    </RequiredDialog>
  )
}
