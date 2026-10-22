import { Button } from '@keiko/ui-web/components/button'
import { toast } from '@keiko/ui-web/components/sonner'
import { Tooltip, TooltipContent, TooltipTrigger } from '@keiko/ui-web/components/tooltip'
import { Braces } from 'lucide-react'
import { messageOf } from '@/lib/device/errors'
import { useT } from '@/lib/i18n/useT'
import { usePhone } from '@/lib/screen/usePhone'
import { Segmented } from '@/components/controls/Segmented'
import { useNoteTypeDraft } from '../NoteTypeDraft'
import { formatCode } from './code/formatCode'

/** Front, back or styling, and Format. */
export function TemplateToolbar() {
  const t = useT()
  const phone = usePhone()
  const { side, chooseSide, value, code } = useNoteTypeDraft()
  const format = () =>
    void formatCode(value, side === 'styling' ? 'css' : 'html')
      .then((formatted) => code.current?.replace(formatted))
      .catch((error: unknown) => {
        // Code Prettier can't parse (common in Anki's templates) is still indented;
        // the toast gives Prettier's first line, not the code frame.
        code.current?.reindent()
        toast(t('noteTypes.formatFailed'), {
          description: messageOf(error).split('\n')[0],
        })
      })
  return (
    <div className="flex flex-wrap items-center gap-2.5 px-4 py-2.5 sm:px-5">
      <Segmented
        label={t('noteTypes.side')}
        value={side}
        options={[
          { value: 'front', label: t('noteTypes.front') },
          { value: 'back', label: t('noteTypes.back') },
          { value: 'styling', label: t('noteTypes.styling') },
        ]}
        onChange={chooseSide}
      />
      <div className="ms-auto flex items-center gap-2">
        {!phone && side !== 'styling' && (
          <span className="text-meta text-ink-4">{t('noteTypes.templateLanguage')}</span>
        )}
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="ghost" size="icon" aria-label={t('noteTypes.format')} onClick={format}>
              <Braces />
            </Button>
          </TooltipTrigger>
          <TooltipContent>{t('noteTypes.format')}</TooltipContent>
        </Tooltip>
      </div>
    </div>
  )
}
