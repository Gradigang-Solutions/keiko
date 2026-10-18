import { providerNames, type Connection, type ProviderId } from '@keiko/ai'
import { Button } from '@keiko/ui-web/components/button'
import { Input } from '@keiko/ui-web/components/input'
import { Check, Layers, MessageCircle, Sparkle } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { useDevice } from '@/lib/deviceContext'
import { reportFailure } from '@/lib/errors'
import { useT } from '@/lib/language'
import { Frame } from './Frame'

/**
 * The AI tutor (13 · O3), the third step on a wide screen: what AI does, a provider connected with
 * the user's key, and what turning it on means (architecture/ai.md §5: this screen is that
 * notice). Finish turns AI on once a provider is connected; Skip for now leaves it off. Phones
 * skip it (Settings has it).
 */
export function AiTutor({
  onBack,
  onSkip,
  onFinish,
}: {
  onBack: () => void
  onSkip: () => void
  /** AI is on, a provider connected. */
  onFinish: () => void
}) {
  const t = useT()
  const { bus } = useDevice()
  const [connections, setConnections] = useState<Connection[] | null>(null)
  const [busy, setBusy] = useState(false)
  const reload = () =>
    void bus
      .query('ai.provider.list')
      .then(setConnections)
      .catch(() => setConnections([]))
  // oxlint-disable-next-line react-hooks/exhaustive-deps -- read once, then after each connection
  useEffect(reload, [])
  const connected = (connections?.length ?? 0) > 0
  const finish = async () => {
    setBusy(true)
    try {
      await bus.execute('settings.ai.enabled.set', { value: true })
      onFinish()
    } catch (error) {
      reportFailure(t, error)
      setBusy(false)
    }
  }
  return (
    <Frame step={3} steps={3}>
      <div className="flex flex-col gap-2">
        <h1 className="font-serif text-[34px] leading-tight tracking-[-0.015em] sm:text-[42px]">
          {t('onboarding.aiTitle')}
        </h1>
        <p className="font-serif text-[17px] text-ink-3">{t('onboarding.aiBody')}</p>
      </div>
      <ul className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-5">
        <Feature icon={<MessageCircle />} title={t('onboarding.aiExplain')}>
          {t('onboarding.aiExplainBody')}
        </Feature>
        <Feature icon={<Layers />} title={t('onboarding.aiDecks')}>
          {t('onboarding.aiDecksBody')}
        </Feature>
        <Feature icon={<Sparkle />} title={t('onboarding.aiPatterns')}>
          {t('onboarding.aiPatternsBody')}
        </Feature>
      </ul>
      <div className="flex flex-col gap-2.5">
        <p className="text-[13px] text-ink-3">{t('settings.providersBody')}</p>
        {(['anthropic', 'openai'] as const).map((provider) => (
          <Provider
            key={provider}
            provider={provider}
            connection={connections?.find((c) => c.provider === provider) ?? null}
            onConnected={reload}
          />
        ))}
        <p className="text-[12.5px] text-ink-4">{t('settings.aiNotice')}</p>
      </div>
      <div className="mt-auto flex flex-wrap items-center gap-3 pt-8">
        <Button variant="ghost" onClick={onBack}>
          {t('onboarding.back')}
        </Button>
        <button
          type="button"
          className="ms-auto text-[14px] text-ink-3 hover:text-ink-1"
          onClick={onSkip}
        >
          {t('onboarding.skip')}
        </button>
        <Button disabled={!connected || busy} onClick={() => void finish()}>
          {t('onboarding.finish')}
        </Button>
      </div>
    </Frame>
  )
}

function Feature({ icon, title, children }: { icon: ReactNode; title: string; children: string }) {
  return (
    <li className="flex items-start gap-3 text-[14px] [&_svg]:size-4">
      <span className="mt-0.5 text-brand-text">{icon}</span>
      <span>
        <b className="font-semibold text-ink-1">{title}</b>{' '}
        <span className="text-ink-3">{children}</span>
      </span>
    </li>
  )
}

/** A provider: its key and Connect (checked with the provider), or connected with its key's end. */
function Provider({
  provider,
  connection,
  onConnected,
}: {
  provider: ProviderId
  connection: Connection | null
  onConnected: () => void
}) {
  const t = useT()
  const { bus } = useDevice()
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState(false)
  const name = providerNames[provider]
  const connect = async () => {
    setBusy(true)
    try {
      await bus.execute('ai.provider.connect', { provider, key })
      setKey('')
      onConnected()
    } catch (error) {
      reportFailure(t, error)
    } finally {
      setBusy(false)
    }
  }
  return (
    <form
      className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface px-4 py-3"
      onSubmit={(event) => {
        event.preventDefault()
        void connect()
      }}
    >
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-[14.5px] font-semibold">{name}</span>
        <span className="text-[12.5px] text-ink-4">
          {connection
            ? t('settings.providerKey', { hint: connection.hint })
            : t(provider === 'anthropic' ? 'onboarding.aiClaude' : 'onboarding.aiGpt')}
        </span>
      </span>
      {connection ? (
        <span className="flex items-center gap-1.5 text-[13px] text-green">
          <Check className="size-4" />
          {t('onboarding.aiConnected')}
        </span>
      ) : (
        <>
          <Input
            type="password"
            dir="ltr"
            autoComplete="off"
            aria-label={t('settings.apiKey', { provider: name })}
            placeholder={t('settings.apiKey', { provider: name })}
            className="h-8 w-56"
            value={key}
            onChange={(event) => setKey(event.target.value)}
          />
          <Button size="sm" type="submit" disabled={busy || !key.trim()}>
            {t('settings.connect')}
          </Button>
        </>
      )}
    </form>
  )
}
