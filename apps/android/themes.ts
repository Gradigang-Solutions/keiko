import { themes, type Theme } from '@keiko/tokens'
import { join } from 'node:path'
import { color, values, writeResource } from './resource.ts'

const splash = (name: string, background: string) =>
  [
    `    <style name="${name}" parent="AppTheme.NoActionBar">`,
    `        <item name="android:windowSplashScreenBackground">${background}</item>`,
    '    </style>',
  ].join('\n')

export function writeSplashThemes(res: string): void {
  const styles = Object.entries<Theme>(themes).map(([id, theme]) =>
    splash(`Splash_${id}`, theme.colors.paper),
  )
  writeResource(
    join(res, 'values/splash_themes.xml'),
    values([
      color('launch_paper', themes.keikoLight.colors.paper),
      splash('Launch', '@color/launch_paper'),
      ...styles,
    ]),
  )
  writeResource(
    join(res, 'values-night/splash_themes.xml'),
    values([color('launch_paper', themes.keikoDark.colors.paper)]),
  )
}
