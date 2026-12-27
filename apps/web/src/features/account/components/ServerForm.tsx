import { compatibility, type ServerRelease } from '@keiko/data'
import { Button } from '@keiko/ui-web/components/button'
import { Input } from '@keiko/ui-web/components/input'
import { TriangleAlert } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { reportFailure, useBusy } from '@/shared/hooks/device/useRun'
import { useShellInfo } from '@/shared/hooks/device/useShellInfo'
import { useT } from '@/shared/hooks/i18n/useT'
import { useOpenWork } from '@/shared/hooks/screen/useOpenWork'
import { serverRefusal, shell, type ServerRefusal } from '@/shared/lib/native/shell'
import { APP_RELEASE } from '@/shared/lib/sync/versions'
import { Notice } from '@/shared/ui/feedback/Notice'
import { FormError } from '@/shared/ui/forms/FormError'

type Found = ServerRelease & { url: string }

export function ServerForm({
  open = true,
  leaving,
  onClose,
}: {
  open?: boolean
  leaving?: string | undefined
  onClose?: () => void
}) {
  const t = useT()
  const [typed, setTyped] = useState('')
  useOpenWork(typed !== '')
  const { busy, refusal, found, check, use, reset } = useServerChoice(
    open,
    leaving !== undefined,
    onClose,
  )
  const warning = useWarning(found)
  const label = busy
    ? 'server.checking'
    : warning
      ? 'server.useAnyway'
      : found
        ? 'server.change'
        : 'server.use'
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        if (found) use(found.url)
        else check(typed)
      }}
    >
      <Input
        autoFocus
        dir="ltr"
        inputMode="url"
        autoCapitalize="none"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        aria-label={t('server.address')}
        placeholder="keiko.sn.ls"
        readOnly={busy}
        value={typed}
        onChange={(event) => {
          setTyped(event.target.value)
          reset()
        }}
      />
      {refusal && <FormError>{t(`server.${refusal}`)}</FormError>}
      {warning && <Notice icon={<TriangleAlert />}>{warning}</Notice>}
      {found && leaving && <p className="text-ui text-ink-3">{leaving}</p>}
      <div className="flex justify-end gap-2">
        {onClose && (
          <Button type="button" variant="ghost" onClick={onClose}>
            {t('dialog.cancel')}
          </Button>
        )}
        <Button type="submit" disabled={busy || !typed.trim()}>
          {t(label)}
        </Button>
      </div>
    </form>
  )
}

function useServerChoice(open: boolean, confirms: boolean, onClose: (() => void) | undefined) {
  const t = useT()
  const info = useShellInfo()
  const [busy, during] = useBusy()
  const [refusal, setRefusal] = useState<ServerRefusal | null>(null)
  const [found, setFound] = useState<Found | null>(null)
  const closing = useRef<AbortController | null>(null)
  useEffect(() => {
    if (!open) return
    const controller = new AbortController()
    closing.current = controller
    return () => controller.abort()
  }, [open])
  const failed = (error: unknown) => {
    const refused = serverRefusal(error)
    if (refused) setRefusal(refused)
    else reportFailure(t, error)
  }
  const reset = () => {
    setRefusal(null)
    setFound(null)
  }
  const use = (url: string) => void during(async () => shell()?.useServer({ url }), failed)
  const check = (url: string) => {
    reset()
    const signal = closing.current?.signal
    void during(
      async () => {
        const server = await shell()?.checkServer({ url })
        if (!server || signal?.aborted) return
        if (server.url === info?.server) return onClose?.()
        if (confirms || compatibility(server, APP_RELEASE) !== 'compatible') return setFound(server)
        await shell()?.useServer({ url: server.url })
      },
      (error) => !signal?.aborted && failed(error),
    )
  }
  return { busy, refusal, found, check, use, reset }
}

function useWarning(server: Found | null): string | null {
  const t = useT()
  const state = server && compatibility(server, APP_RELEASE)
  if (state === 'appTooOld') return `${t('sync.appBehind')}. ${t('sync.appBehindBody')}`
  if (state !== 'serverTooOld') return null
  return server?.version
    ? t('sync.serverBehindBody', { version: server.version })
    : t('sync.serverBehindUnknown')
}
