import { ChoiceOption } from '@/components/dialogs/ChoiceOption'
import { RequiredDialog } from '@/components/dialogs/RequiredDialog'
import { useT } from '@/lib/i18n/useT'
import { useDrastic } from './useDrastic'

/** The account's library was replaced: Download it, or Upload this one. */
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
