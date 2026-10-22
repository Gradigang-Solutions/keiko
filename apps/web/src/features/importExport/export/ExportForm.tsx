import { toast } from '@keiko/ui-web/components/sonner'
import { Switch } from '@keiko/ui-web/components/switch'
import { cn } from '@keiko/ui-web/lib/utils'
import { useState, type ReactNode } from 'react'
import { useDevice } from '@/lib/device/DeviceContext'
import { useBusy } from '@/lib/device/errors'
import { saveFile } from '@/lib/files/saveFile'
import { useFormat } from '@/lib/i18n/useFormat'
import { useT } from '@/lib/i18n/useT'
import { Row, Segmented } from '@/components/SettingRow'
import { Panel } from '@/components/panel/Panel'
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
        await saveFile(exports, file)
        toast.success(t('settings.libraryExported', { name: file.name }))
      } else {
        const file = await bus.execute('export.run', {
          scope: scopeOf(what),
          format: kind,
          history,
        })
        await saveFile(exports, file)
        toast.success(t('settings.exported', { name: file.name, notes: format.number(file.notes) }))
      }
      onDone?.()
    })
  const rows = (
    <>
      <Row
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
      </Row>
      {kind !== 'keiko' && (
        <Row label={t('settings.exportWhat')}>
          <ExportScopeSelect value={what} onChange={setWhat} />
        </Row>
      )}
      {kind === 'keiko' && (
        <Row
          label={t('settings.libraryMedia')}
          description={t('settings.libraryMediaBody')}
          htmlFor={`${id}-media`}
        >
          <Switch id={`${id}-media`} checked={media} onCheckedChange={setMedia} />
        </Row>
      )}
      {kind === 'apkg' && (
        <Row
          label={t('settings.exportHistory')}
          description={t('settings.exportHistoryBody')}
          htmlFor={`${id}-history`}
        >
          <Switch id={`${id}-history`} checked={history} onCheckedChange={setHistory} />
        </Row>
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
