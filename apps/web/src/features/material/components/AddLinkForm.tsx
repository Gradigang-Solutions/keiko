import { Button } from '@keiko/ui-web/components/button'
import { Input } from '@keiko/ui-web/components/input'
import { Link2 } from 'lucide-react'
import { useState } from 'react'
import { useOpenWork } from '@/shared/hooks/screen/useOpenWork'
import { useT } from '@/shared/hooks/i18n/useT'
import { isWebUrl } from '../lib/materialFiles'

/** Not a form of its own: it can sit in one (New topic). */
export function AddLinkForm({ onAdd }: { onAdd: (url: string) => Promise<boolean> }) {
  const t = useT()
  const [url, setUrl] = useState('')
  useOpenWork(url !== '')
  const submit = () => {
    if (!isWebUrl(url)) return
    void onAdd(url).then((added) => added && setUrl(''))
  }
  return (
    <div className="flex gap-2">
      <Input
        type="url"
        dir="ltr"
        value={url}
        placeholder={t('material.linkPlaceholder')}
        aria-label={t('material.addLink')}
        aria-invalid={url.trim() !== '' && !isWebUrl(url)}
        onChange={(event) => setUrl(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== 'Enter') return
          event.preventDefault()
          submit()
        }}
      />
      <Button type="button" variant="outline" disabled={!isWebUrl(url)} onClick={submit}>
        <Link2 />
        {t('material.addLink')}
      </Button>
    </div>
  )
}
