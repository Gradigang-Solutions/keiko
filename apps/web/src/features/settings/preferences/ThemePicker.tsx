import { Switch } from '@keiko/ui-web/components/switch'
import { darkThemeIds, lightThemeIds, themes, type ThemeId } from '@keiko/tokens'
import { cn } from '@keiko/ui-web/lib/utils'
import { useEffect } from 'react'
import { useRun } from '@/lib/device/errors'
import { useT } from '@/lib/i18n/useT'
import { useChosenThemes } from '@/theme/theme'
import { SettingRow } from '@/components/settings/SettingRow'
import { SearchSelect } from '@/components/forms/select/SearchSelect'
import { useSetting } from '@/components/settings/useSetting'

/** Light, dark or the system's, and the theme for each; a highlighted theme previews live. */
export function ThemePicker() {
  const t = useT()
  const run = useRun()
  const [theme, setTheme] = useSetting('appearance.theme')
  const [light, setLight] = useSetting('appearance.lightTheme')
  const [dark, setDark] = useSetting('appearance.darkTheme')
  const chosen = useChosenThemes()
  const matching = theme === 'system'
  // The highlighted theme shows whatever the system's mode.
  const preview = (id: ThemeId | null) =>
    id
      ? run('ui.settingPreview.set', { key: 'appearance.theme', value: id })
      : run('ui.settingPreview.clear')
  useEffect(() => () => run('ui.settingPreview.clear'), [run])
  const lightGroup = { label: t('settings.theme.light'), ids: lightThemeIds }
  const darkGroup = { label: t('settings.theme.dark'), ids: darkThemeIds }
  return (
    <>
      <SettingRow
        label={t('settings.theme.system')}
        description={t('settings.theme.systemBody')}
        htmlFor="setting-match-system"
      >
        <Switch
          id="setting-match-system"
          checked={matching}
          disabled={chosen === undefined}
          onCheckedChange={(on) => chosen && setTheme(on ? 'system' : chosen.theme)}
        />
      </SettingRow>
      {matching ? (
        <>
          <SettingRow label={t('settings.theme.lightTheme')} htmlFor="setting-light-theme">
            <ThemeSelect
              id="setting-light-theme"
              value={light}
              groups={[lightGroup]}
              onChange={setLight}
              onPreview={preview}
            />
          </SettingRow>
          <SettingRow label={t('settings.theme.darkTheme')} htmlFor="setting-dark-theme">
            <ThemeSelect
              id="setting-dark-theme"
              value={dark}
              groups={[darkGroup]}
              onChange={setDark}
              onPreview={preview}
            />
          </SettingRow>
        </>
      ) : (
        <SettingRow label={t('settings.theme.theme')} htmlFor="setting-theme">
          <ThemeSelect
            id="setting-theme"
            value={chosen?.theme}
            groups={[lightGroup, darkGroup]}
            onChange={setTheme}
            onPreview={preview}
          />
        </SettingRow>
      )}
    </>
  )
}

function Swatch({ id, className }: { id: ThemeId; className?: string }) {
  const { colors } = themes[id]
  return (
    <span
      aria-hidden
      className={cn('flex shrink-0 items-center gap-1 rounded-md border px-1.5', className)}
      style={{ background: colors.paper, borderColor: colors.line }}
    >
      {[colors.accent, colors.ink3, colors.green, colors.red].map((color, i) => (
        <span key={i} className="size-2 rounded-full" style={{ background: color }} />
      ))}
    </span>
  )
}

function ThemeSelect({
  id,
  value,
  groups,
  onChange,
  onPreview,
}: {
  id?: string
  value: ThemeId | undefined
  groups: readonly { label: string; ids: readonly ThemeId[] }[]
  onChange: (id: ThemeId) => void
  onPreview: (id: ThemeId | null) => void
}) {
  const t = useT()
  const theme = value && themes[value]
  return (
    <SearchSelect
      {...(id ? { id } : {})}
      value={value}
      disabled={!theme}
      triggerStyle={
        theme
          ? {
              background: theme.colors.paper,
              borderColor: theme.colors.line,
              color: theme.colors.ink1,
            }
          : undefined
      }
      trigger={
        <>
          <span className="min-w-0 flex-1 truncate">{theme?.name}</span>
          {value && <Swatch id={value} className="h-5 border-0 px-0" />}
        </>
      }
      groups={groups.map((group) => ({
        label: group.label,
        items: group.ids.map((themeId) => ({
          value: themeId,
          keywords: [themes[themeId].name],
          content: (
            <>
              <Swatch id={themeId} className="h-5" />
              <span className="min-w-0 flex-1 truncate">{themes[themeId].name}</span>
            </>
          ),
        })),
      }))}
      placeholder={t('settings.theme.search')}
      empty={t('settings.theme.none')}
      onSelect={(next) => onChange(next as ThemeId)}
      onHighlight={(next) => {
        if (next === null) onPreview(null)
        else if (next in themes) onPreview(next as ThemeId)
      }}
    />
  )
}
