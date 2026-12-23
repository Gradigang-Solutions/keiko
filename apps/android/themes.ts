import { logoOf, themes, type Theme } from '@keiko/tokens'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const resources = (lines: string[]) =>
  ['<?xml version="1.0" encoding="utf-8"?>', '<resources>', ...lines, '</resources>', ''].join('\n')

const color = (name: string, value: string) => `    <color name="${name}">${value}</color>`

const splash = (name: string, background: string) =>
  [
    `    <style name="${name}" parent="AppTheme.NoActionBar">`,
    `        <item name="android:windowSplashScreenBackground">${background}</item>`,
    '    </style>',
  ].join('\n')

const write = (folder: string, lines: string[]) => {
  mkdirSync(folder, { recursive: true })
  writeFileSync(join(folder, 'splash_themes.xml'), resources(lines))
}

export function writeSplashThemes(res: string): void {
  write(join(res, 'values'), [
    color('launch_paper', themes.keikoLight.colors.paper),
    color('icon_background', logoOf(themes.keikoLight).tile),
    splash('Launch', '@color/launch_paper'),
    ...Object.entries<Theme>(themes).map(([id, theme]) =>
      splash(`Splash_${id}`, theme.colors.paper),
    ),
  ])
  write(join(res, 'values-night'), [color('launch_paper', themes.keikoDark.colors.paper)])
}
