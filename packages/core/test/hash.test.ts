import { expect, test } from 'vitest'
import { derivedId, hex, sha256, utf8 } from '../src/hash.ts'

const digest = (text: string) => hex(sha256(utf8(text)))

// Released ids and file names were made with these: they must never change.
test('hashes and derived ids stay the ones released', () => {
  expect(digest('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855')
  expect(digest('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
  expect(digest('Café crème')).toBe(
    'd8ceb770671d10ab6e346f141435984747456e858d6dfb956a1e0f4ea9dc4977',
  )
  expect(digest('DNA 🧬 helix')).toBe(
    '1d57546e5203c3627072ed7f7edd08978d8dc9ef99269c67a4a8556d9f6ddf21',
  )
  expect(digest('lone \ud83e')).toBe(
    'ae05e987cf7d4d5efed270b446b0c0efc220fa2803509b56c2af983af279a407',
  )
  expect(digest('Krebs cycle, '.repeat(40))).toBe(
    '9a2101001e48cf797effa49d185b2a289de37bffa17db421d68f453c46937a8a',
  )
  expect(derivedId('anki:note:Ol9{v.X%U&')).toBe('98b3868a-6158-8b2f-a742-1a06f7f3a5be')
  expect(derivedId('topics:Biologie moléculaire')).toBe('3dd6b53f-42ba-8118-b7cf-4ca3a3a239df')
  expect(derivedId('media:细胞🧫.png')).toBe('6d0a9248-ebd2-88b5-99b6-95484acef869')
})
