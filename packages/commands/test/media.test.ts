import { describe, expect, test } from 'vitest'
import { createTestApp } from '../src/testing/index.ts'

const hash = (digit: string) => digit.repeat(64)

describe('media', () => {
  test('media.add keeps a file under its name, or a name of its own when that one is taken', async () => {
    const { bus, store, files } = createTestApp()
    files.upload(hash('a'))
    files.upload(hash('b'))

    expect(
      await bus.execute('media.add', { name: 'image.png', blobId: hash('a'), size: 100 }),
    ).toEqual({
      name: 'image.png',
    })
    // The same file again changes nothing; another under a taken name gets one of its own.
    expect(
      await bus.execute('media.add', { name: 'image.png', blobId: hash('a'), size: 100 }),
    ).toEqual({
      name: 'image.png',
    })
    expect(
      await bus.execute('media.add', { name: 'image.png', blobId: hash('b'), size: 100 }),
    ).toEqual({
      name: 'image-bbbbbbbb.png',
    })
    const media = await store.all('media')
    expect(media.map((row) => [row.name, row.blobId]).toSorted()).toEqual([
      ['image-bbbbbbbb.png', hash('b')],
      ['image.png', hash('a')],
    ])
  })
})
