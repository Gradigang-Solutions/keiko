import { Button } from '@keiko/ui-web/components/button'
import { Upload } from 'lucide-react'
import { useRef } from 'react'
import { useT } from '@/shared/hooks/i18n/useT'
import { MATERIAL_TYPES } from '@/features/material'

export function UploadButton({ onFiles }: { onFiles: (files: File[]) => void }) {
  const t = useT()
  const browse = useRef<HTMLInputElement>(null)
  return (
    <Button variant="outline" size="sm" onClick={() => browse.current?.click()}>
      <Upload />
      {t('topic.upload')}
      <input
        ref={browse}
        type="file"
        multiple
        accept={MATERIAL_TYPES}
        className="hidden"
        onChange={(event) => {
          onFiles([...(event.target.files ?? [])])
          event.target.value = ''
        }}
      />
    </Button>
  )
}
