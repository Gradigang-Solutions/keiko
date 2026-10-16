import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, onTestFinished, test } from 'vitest'
import * as fc from 'fast-check'
import { openAnkiPackage, type AnkiBatch, type AnkiPackage, type Generation } from '../src/index.ts'
import sqlite3InitModule from '@sqlite.org/sqlite-wasm'
import { sqliteWasmOpener } from '../browser/index.ts'
import { fileSource, openNodeSqlite } from '../node/index.ts'
import { buildPackage, bytesSource } from '../testing/build.ts'
import { sample } from '../testing/sample.ts'

/** Opened for the current test, and closed when it ends, passed or not. */
async function open(generation: Generation) {
  const pkg = await openAnkiPackage(
    bytesSource(await buildPackage(sample, generation)),
    openNodeSqlite,
  )
  onTestFinished(() => pkg.close())
  return pkg
}

const byId = <T extends { id: number }>(list: readonly T[]) =>
  [...list].toSorted((a, b) => a.id - b.id)

/** Everything a package holds, media as names and sizes. */
async function contents(pkg: AnkiPackage) {
  const { settings, noteTypes, decks, presets } = pkg
  return {
    settings,
    noteTypes: byId(noteTypes),
    decks: byId(decks),
    presets: byId(presets),
    content: await pkg.batch(null, Number.MAX_SAFE_INTEGER),
    media: pkg.media
      .map(({ name, size }) => ({ name, size }))
      .toSorted((a, b) => (a.name < b.name ? -1 : 1)),
  }
}

describe('reading Anki packages', () => {
  test.each(['legacy1', 'legacy2', 'latest'] as const)(
    'a %s package reads back as written',
    async (generation) => {
      const pkg = await open(generation)

      expect(pkg.generation).toBe(generation)
      const { media, ...read } = await contents(pkg)
      const { media: written, unreachable: _unreachable, ...expected } = sample
      expect(read).toEqual(expected)
      expect(await pkg.counts()).toEqual({ notes: 12, cards: 18, reviews: 7 })
      const perDeck = new Map<number, number>()
      for (const card of sample.content.cards) {
        const deck = card.originalDeckId || card.deckId
        perDeck.set(deck, (perDeck.get(deck) ?? 0) + 1)
      }
      expect(await pkg.deckCardCounts()).toEqual(perDeck)
      expect(
        await Promise.all(pkg.media.map(async (file) => [file.name, await file.read()])),
      ).toEqual(written.map(({ name, data }) => [name, data]))
      expect(media).toEqual(written.map(({ name, data }) => ({ name, size: data.length })))
    },
  )

  test('a package opened with SQLite’s WebAssembly build (the browser) reads as with node:sqlite', async () => {
    const sqlite3 = sqlite3InitModule()
    const openWasm = sqliteWasmOpener(() => sqlite3)
    // A collection exported in write-ahead-log mode too, as Anki's desktop app keeps one.
    for (const [generation, wal] of [
      ['legacy2', false],
      ['latest', false],
      ['latest', true],
    ] as const) {
      const bytes = await buildPackage(sample, generation, { wal })
      const browser = await openAnkiPackage(bytesSource(bytes), openWasm)
      onTestFinished(() => browser.close())
      const node = await open(generation)
      expect(await contents(browser)).toEqual(await contents(node))
      expect(await browser.deckCardCounts()).toEqual(await node.deckCardCounts())
    }
  })

  test('batches of any size return every note once, with its cards and log', async () => {
    const pkg = await open('latest')
    await fc.assert(
      fc.asyncProperty(fc.integer({ min: 1, max: 13 }), async (size) => {
        const all: AnkiBatch = { notes: [], cards: [], reviews: [] }
        let after: number | null = null
        for (;;) {
          const batch = await pkg.batch(after, size)
          if (batch.notes.length === 0) break
          expect(batch.notes.length).toBeLessThanOrEqual(size)
          all.notes.push(...batch.notes)
          all.cards.push(...batch.cards)
          all.reviews.push(...batch.reviews)
          after = batch.notes.at(-1)!.id
        }
        all.reviews.sort((a, b) => a.id - b.id)
        expect(all).toEqual(sample.content)
      }),
      { numRuns: 20 },
    )
  })

  /**
   * Real exports: the same deck exported by Anki in both generations it writes today reads the
   * same, field for field (two separate code paths: JSON, and protobuf with zstd). The committed
   * files have no media; set KEIKO_ANKI_SAMPLES to a folder of exports (`<name>.apkg` beside
   * `<name>-legacy-2.apkg`, with media) to check large ones too.
   */
  test('both generations of a real Anki export read the same', async () => {
    const fixtures = join(import.meta.dirname, 'fixtures')
    const local = process.env['KEIKO_ANKI_SAMPLES']
    const folders = [fixtures, ...(local && existsSync(local) ? [local] : [])]
    const pairs = folders.flatMap((folder) =>
      readdirSync(folder)
        .filter((name) => /\.(apkg|colpkg)$/.test(name) && !name.includes('legacy-2'))
        .map((name) => ({
          latest: join(folder, name),
          legacy: join(folder, name.replace(/(-nomedia)?\.(\w+)$/, '-legacy-2$1.$2')),
        }))
        .filter(({ legacy }) => existsSync(legacy)),
    )
    expect(pairs.length).toBeGreaterThanOrEqual(2)

    for (const pair of pairs) {
      const [latest, legacy] = await Promise.all(
        [pair.latest, pair.legacy].map(async (path) => {
          const source = await fileSource(path)
          onTestFinished(() => source.close())
          const pkg = await openAnkiPackage(source, openNodeSqlite)
          onTestFinished(() => pkg.close())
          return { pkg, source }
        }),
      )
      expect([latest!.pkg.generation, legacy!.pkg.generation]).toEqual(['latest', 'legacy2'])
      expect({ file: pair.latest, ...(await contents(latest!.pkg)) }).toEqual({
        file: pair.latest,
        ...(await contents(legacy!.pkg)),
      })
      // A few media files decompress to the same bytes in both.
      for (const file of latest!.pkg.media.slice(0, 5)) {
        const twin = legacy!.pkg.media.find((other) => other.name === file.name)
        expect(await file.read()).toEqual(await twin!.read())
      }
    }
  })
})
