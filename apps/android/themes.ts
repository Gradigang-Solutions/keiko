import { themes, wallpaperPapers, type Theme } from '@keiko/tokens'
import { join } from 'node:path'
import { bool, color, values, writeResource } from './resource.ts'

const splash = (name: string, background: string, light: string) =>
  [
    `    <style name="${name}" parent="AppTheme.NoActionBar">`,
    `        <item name="android:windowSplashScreenBackground">${background}</item>`,
    `        <item name="android:windowLightStatusBar">${light}</item>`,
    `        <item name="android:windowLightNavigationBar">${light}</item>`,
    '    </style>',
  ].join('\n')

const launch = (theme: Theme) => [
  color('launch_paper', theme.colors.paper),
  bool('launch_light', theme.mode === 'light'),
]

export function writeSplashThemes(res: string): void {
  const styles = Object.entries<Theme>(themes).map(([id, theme]) =>
    splash(`Splash_${id}`, theme.colors.paper, String(theme.mode === 'light')),
  )
  writeResource(
    join(res, 'values/splash_themes.xml'),
    values([
      ...launch(themes.keikoLight),
      splash('Launch', '@color/launch_paper', '@bool/launch_light'),
      ...styles,
    ]),
  )
  writeResource(
    join(res, 'values-v31/splash_themes.xml'),
    values(
      Object.entries(wallpaperPapers).map(([id, paper]) =>
        splash(`Splash_${id}`, `@android:color/${paper}`, String(id === 'wallpaperLight')),
      ),
    ),
  )
  writeResource(join(res, 'values-night/splash_themes.xml'), values(launch(themes.keikoDark)))
}
