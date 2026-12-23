import { toast } from '@keiko/ui-web/components/sonner'
import { Switch } from '@keiko/ui-web/components/switch'
import { cn } from '@keiko/ui-web/lib/utils'
import { useState, type ReactNode } from 'react'
import { useDevice } from '@/shared/hooks/device/useDevice'
import { useBusy } from '@/shared/hooks/device/useRun'
import { saveFile } from '@/shared/lib/saveFile'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import { Segmented } from '@/shared/ui/controls/Segmented'
import { SettingRow } from '@/shared/ui/SettingRow'
import { Panel } from '@/shared/ui/panel/Panel'
import { ExportScopeSelect } from './ExportScopeSelect'

function scopeOf(value: string) {
  const [kind, id] = value.split(':') as [string, string]
  return kind === 'deck'
    ? ({ kind: 'deck', deckId: id } as const)
    : kind === 'topic'
      ? ({ kind: 'topic', topicId: id } as const)
      : ({ kind: 'all' } as const)
}

export function ExportForm({
  id,
  footer,
  onDone,
  framed = false,
}: {
  id: string
  footer: (busy: boolean) => ReactNode
  onDone?: () => void
  framed?: boolean
}) {
  const t = useT()
  const format = useFormat()
  const { bus, exports } = useDevice()
  const [what, setWhat] = useState('all')
  const [kind, setKind] = useState<'keiko' | 'apkg' | 'csv'>('keiko')
  const [history, setHistory] = useState(true)
  const [media, setMedia] = useState(true)
  const [busy, during] = useBusy()
  const run = () =>
    during(async () => {
      if (kind === 'keiko') {
        const file = await bus.execute('library.export', { media })
        if (!(await saveFile(exports, file))) return
        toast.success(t('settings.libraryExported', { name: file.name }))
      } else {
        const file = await bus.execute('export.run', {
          scope: scopeOf(what),
          format: kind,
          history,
        })
        if (!(await saveFile(exports, file))) return
        toast.success(t('settings.exported', { name: file.name, notes: format.number(file.notes) }))
      }
      onDone?.()
    })
  const rows = (
    <>
      <SettingRow
        label={t('settings.exportFormat')}
        description={t(kind === 'keiko' ? 'settings.libraryFileBody' : 'settings.exportFormatBody')}
      >
        <Segmented
          label={t('settings.exportFormat')}
          value={kind}
          options={[
            { value: 'keiko', label: '.keiko' },
            { value: 'apkg', label: '.apkg' },
            { value: 'csv', label: 'CSV' },
          ]}
          onChange={setKind}
        />
      </SettingRow>
      {kind !== 'keiko' && (
        <SettingRow label={t('settings.exportWhat')}>
          <ExportScopeSelect value={what} onChange={setWhat} />
        </SettingRow>
      )}
      {kind === 'keiko' && (
        <SettingRow
          label={t('settings.libraryMedia')}
          description={t('settings.libraryMediaBody')}
          htmlFor={`${id}-media`}
        >
          <Switch id={`${id}-media`} checked={media} onCheckedChange={setMedia} />
        </SettingRow>
      )}
      {kind === 'apkg' && (
        <SettingRow
          label={t('settings.exportHistory')}
          description={t('settings.exportHistoryBody')}
          htmlFor={`${id}-history`}
        >
          <Switch id={`${id}-history`} checked={history} onCheckedChange={setHistory} />
        </SettingRow>
      )}
    </>
  )
  return (
    <form
      id={id}
      onSubmit={(event) => {
        event.preventDefault()
        if (!busy) void run()
      }}
      className={cn(framed && 'flex flex-col gap-4.5')}
    >
      {framed ? <Panel clip="hidden">{rows}</Panel> : rows}
      {footer(busy)}
    </form>
  )
}
