import { Button } from '@keiko/ui-web/components/button'
import { Input } from '@keiko/ui-web/components/input'
import { X } from 'lucide-react'
import { useState } from 'react'
import { Pill } from '@/shared/ui/controls/Pill'
import { SettingRow } from '@/shared/ui/SettingRow'
import { SettingsGroup } from '@/shared/ui/SettingsGroup'
import { useT } from '@/shared/hooks/i18n/useT'
import { useAdminRun } from '../../hooks/useAdminRun'

const DOMAIN = /^(?:[a-z0-9-]+\.)+[a-z]{2,}$/

export function DomainsGroup({ domains, onChange }: { domains: string[]; onChange: () => void }) {
  const t = useT()
  const run = useAdminRun(onChange)
  const [draft, setDraft] = useState('')
  const typed = draft.trim().toLowerCase().replace(/^@/, '')
  const set = (next: string[]) => run('admin.registration.domains.set', { domains: next })
  const add = () => {
    if (!DOMAIN.test(typed) || domains.includes(typed)) return
    set([...domains, typed])
    setDraft('')
  }
  return (
    <SettingsGroup title={t('admin.domains')} caption={t('admin.domainsInfo')}>
      <SettingRow label={t('admin.domainsAllowed')} stacked>
        <div className="flex flex-wrap items-center gap-1.5">
          {domains.length === 0 && (
            <span className="text-ui text-ink-3">{t('admin.anyDomain')}</span>
          )}
          {domains.map((domain) => (
            <Pill key={domain} mono className="inline-flex items-center gap-1">
              {domain}
              <button
                type="button"
                aria-label={t('admin.removeDomain', { domain })}
                className="text-ink-4 hover:text-ink-1 [&_svg]:size-3"
                onClick={() => set(domains.filter((other) => other !== domain))}
              >
                <X />
              </button>
            </Pill>
          ))}
        </div>
        <form
          className="flex gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            add()
          }}
        >
          <Input
            value={draft}
            placeholder="example.org"
            aria-label={t('admin.domainsAllowed')}
            className="max-w-64 font-mono"
            onChange={(event) => setDraft(event.target.value)}
          />
          <Button type="submit" variant="outline" disabled={!DOMAIN.test(typed)}>
            {t('admin.addDomain')}
          </Button>
        </form>
      </SettingRow>
    </SettingsGroup>
  )
}
