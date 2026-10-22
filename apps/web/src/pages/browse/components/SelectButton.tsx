import { useT } from '@/shared/hooks/i18n/useT'
import { TextLink } from '@/shared/ui/buttons/TextLink'
import { useBrowse } from '../hooks/state/useBrowse'

export function SelectButton() {
  const t = useT()
  const { selecting, setSelecting } = useBrowse()
  if (selecting) return null
  return <TextLink onClick={() => setSelecting(true)}>{t('browse.select')}</TextLink>
}
