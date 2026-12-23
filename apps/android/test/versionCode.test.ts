import { expect, test } from 'vitest'
import { versionCode } from '../versionCode.ts'

test('a version code grows with each release, a final after its candidates', () => {
  expect(versionCode('0.7.0-rc.1')).toBe(700001)
  expect(versionCode('0.7.0')).toBe(700099)

  const releases = ['0.6.999', '0.7.0-rc.0', '0.7.0-rc.2', '0.7.0-rc.10', '0.7.0', '0.7.1-rc.0']
  const codes = [...releases, '0.7.1', '0.10.0', '1.0.0-rc.0', '1.0.0'].map(versionCode)
  expect(codes).toEqual(codes.toSorted((a, b) => a - b))
  expect(new Set(codes).size).toBe(codes.length)
})

test('a version without a code of its own is refused', () => {
  for (const version of ['0.7', '0.7.0-beta.1', '0.7.0-rc.99', '0.1000.0', '0.7.1000']) {
    expect(() => versionCode(version)).toThrow(version)
  }
})
