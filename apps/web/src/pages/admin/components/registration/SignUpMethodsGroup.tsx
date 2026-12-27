import type { Registration, SignUpMethod } from '@keiko/data'
import { Switch } from '@keiko/ui-web/components/switch'
import { SettingRow } from '@/shared/ui/SettingRow'
import { SettingsGroup } from '@/shared/ui/SettingsGroup'
import { useT } from '@/shared/hooks/i18n/useT'
import { providerNames } from '@/features/account'
import { useAdminRun } from '../../hooks/useAdminRun'

export function SignUpMethodsGroup({
  registration,
  onChange,
}: {
  registration: Registration
  onChange: () => void
}) {
  const t = useT()
  const run = useAdminRun(onChange)
  const { available, methods } = registration
  const allowed = new Set(methods)
  const toggle = (method: SignUpMethod, on: boolean) =>
    run('admin.registration.methods.set', {
      methods: on ? [...methods, method] : methods.filter((other) => other !== method),
    })
  return (
    <SettingsGroup title={t('admin.methods')} caption={t('admin.methodsInfo')}>
      {available.map((method) => (
        <SettingRow
          key={method}
          htmlFor={`sign-up-${method}`}
          label={method === 'passkey' ? t('settings.passkey') : providerNames[method]}
        >
          <Switch
            id={`sign-up-${method}`}
            checked={allowed.has(method)}
            onCheckedChange={(on) => toggle(method, on)}
          />
        </SettingRow>
      ))}
    </SettingsGroup>
  )
}
