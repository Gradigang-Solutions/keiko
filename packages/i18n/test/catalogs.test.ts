import { parse, TYPE, type MessageFormatElement } from '@formatjs/icu-messageformat-parser'
import { expect, test } from 'vitest'
import { ar } from '../src/messages/ar.ts'
import { de } from '../src/messages/de.ts'
import { en } from '../src/messages/en.ts'
import { es } from '../src/messages/es.ts'
import { fr } from '../src/messages/fr.ts'
import { it } from '../src/messages/it.ts'
import { ja } from '../src/messages/ja.ts'
import { ko } from '../src/messages/ko.ts'
import { ru } from '../src/messages/ru.ts'
import { zh } from '../src/messages/zh.ts'

const catalogs: Record<string, Record<string, string>> = { fr, es, de, it, ja, zh, ko, ru, ar }

function argumentsOf(elements: MessageFormatElement[], names = new Set<string>()): Set<string> {
  for (const element of elements) {
    if (element.type === TYPE.tag) argumentsOf(element.children, names)
    else if (element.type !== TYPE.literal && element.type !== TYPE.pound) {
      names.add(element.value)
      if (element.type === TYPE.plural || element.type === TYPE.select)
        for (const option of Object.values(element.options)) argumentsOf(option.value, names)
    }
  }
  return names
}

const argumentList = (message: string) => [...argumentsOf(parse(message))].toSorted().join(', ')

test('every catalog has the keys and message arguments English has', () => {
  const problems: string[] = []
  for (const [language, catalog] of Object.entries(catalogs)) {
    const missing = Object.keys(en).filter((key) => !(key in catalog))
    const extra = Object.keys(catalog).filter((key) => !(key in en))
    if (missing.length) problems.push(`${language} misses ${missing.join(', ')}`)
    if (extra.length) problems.push(`${language} has keys English lacks: ${extra.join(', ')}`)
    for (const [key, message] of Object.entries(catalog)) {
      if (!(key in en)) continue
      const expected = argumentList(en[key as keyof typeof en])
      const actual = argumentList(message)
      if (actual !== expected)
        problems.push(`${language} ${key} uses {${actual}} where English uses {${expected}}`)
    }
  }
  expect(problems).toEqual([])
})
