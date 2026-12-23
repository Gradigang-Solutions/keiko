import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

export function writeResource(path: string, content: string): void {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, `<?xml version="1.0" encoding="utf-8"?>\n${content}\n`)
}

export const color = (name: string, value: string) => `    <color name="${name}">${value}</color>`

export const bool = (name: string, value: boolean) => `    <bool name="${name}">${value}</bool>`

export const values = (lines: string[]) => ['<resources>', ...lines, '</resources>'].join('\n')
