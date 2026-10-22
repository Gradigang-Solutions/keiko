import { useT } from '@/lib/language'
import { TextLink } from '@/components/buttons/TextLink'
import { useBrowse } from './state/useBrowse'

/** "Select" on phone, which turns the list's rows into checkboxes. */
export function SelectButton() {
  const t = useT()
  const { selecting, setSelecting } = useBrowse()
  if (selecting) return null
  return <TextLink onClick={() => setSelecting(true)}>{t('browse.select')}</TextLink>
}
