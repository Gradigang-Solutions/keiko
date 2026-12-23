import { providerNames, type Connection, type ProviderId } from '@keiko/ai'
import { Button } from '@keiko/ui-web/components/button'
import { Input } from '@keiko/ui-web/components/input'
import { toast } from '@keiko/ui-web/components/sonner'
import { cn } from '@keiko/ui-web/lib/utils'
import { useState } from 'react'
import { Confirm } from '@/shared/ui/dialogs/Confirm'
import { SettingRow } from '@/shared/ui/SettingRow'
import { useDevice } from '@/shared/hooks/device/useDevice'
import { useBusy } from '@/shared/hooks/device/useRun'
import { useOpenWork } from '@/shared/hooks/screen/useOpenWork'
import { useT } from '@/shared/hooks/i18n/useT'
import { usePhone } from '@/shared/hooks/usePhone'

export function ProviderRow({
  provider,
  connection,
  onChange,
}: {
  provider: ProviderId
  connection: Connection | null
  onChange: () => void
}) {
  const t = useT()
  const phone = usePhone()
  const { bus } = useDevice()
  const [key, setKey] = useState('')
  useOpenWork(key !== '')
  const [busy, during] = useBusy()
  const [disconnecting, setDisconnecting] = useState(false)
  const name = providerNames[provider]
  const act = (work: () => Promise<unknown>) =>
    during(async () => {
      await work()
      onChange()
    })
  return (
    <SettingRow
      label={name}
      stacked={phone && !connection}
      description={
        connection
          ? t('settings.providerKey', { hint: connection.hint })
          : t('settings.providerNotConnected')
      }
    >
      {connection ? (
        <>
          <Button
            size="sm"
            variant="ghost"
            disabled={busy}
            onClick={() =>
              void act(async () => {
                const { model, answer } = await bus.execute('ai.provider.test', { provider })
                toast(t('settings.testAnswer', { model, answer }))
              })
            }
          >
            {t('settings.test')}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="text-red"
            disabled={busy}
            onClick={() => setDisconnecting(true)}
          >
            {t('settings.disconnect')}
          </Button>
        </>
      ) : (
        <form
          className={cn('flex items-center gap-2', phone && 'w-full')}
          onSubmit={(event) => {
            event.preventDefault()
            void act(async () => {
              await bus.execute('ai.provider.connect', { provider, key })
              setKey('')
              toast(t('settings.providerConnected', { provider: name }))
            })
          }}
        >
          <Input
            type="password"
            dir="ltr"
            autoComplete="off"
            aria-label={t('settings.apiKey', { provider: name })}
            placeholder={t('settings.apiKey', { provider: name })}
            className={phone ? 'h-8 flex-1' : 'h-8 w-56'}
            value={key}
            onChange={(event) => setKey(event.target.value)}
          />
          <Button size="sm" type="submit" disabled={busy || !key.trim()}>
            {t('settings.connect')}
          </Button>
        </form>
      )}
      <Confirm
        open={disconnecting}
        onOpenChange={setDisconnecting}
        title={t('settings.disconnectTitle', { provider: name })}
        body={t('settings.disconnectBody')}
        action={t('settings.disconnect')}
        destructive
        onConfirm={() =>
          void act(() => bus.execute('ai.provider.disconnect', { provider }, { confirmed: true }))
        }
      />
    </SettingRow>
  )
}
