import { expect, test } from 'vitest'
import { codeIn, linkTo, type AppSignInRequest } from './signInLink.ts'

const challenge = 'c'.repeat(43)
const request: AppSignInRequest = { app: 'keiko', challenge }
const code = `${'b'.repeat(200)}.${'s'.repeat(43)}`

test('a link gives its code only to the sign-in that asked for it', () => {
  const link = linkTo(request, code)
  expect(codeIn(link, request)).toBe(code)
  expect(codeIn(link, { ...request, challenge: 'd'.repeat(43) })).toBeNull()
  expect(codeIn(link, { ...request, app: 'keiko-rc' })).toBeNull()
})

test('a malformed link gives no code', () => {
  const links = [
    '',
    'keiko://signed-in',
    `keiko://signed-in?code=${code}`,
    `keiko://signed-in?challenge=${challenge}`,
    `keiko://signed-in.example?code=${code}&challenge=${challenge}`,
    `keiko://other?code=${code}&challenge=${challenge}`,
    `https://signed-in?code=${code}&challenge=${challenge}`,
    `keiko://signed-in?code=${'b'.repeat(200)}&challenge=${challenge}`,
    `keiko://signed-in?code=../../version&challenge=${challenge}`,
    `keiko://signed-in?code=${'b'.repeat(5000)}.${'s'.repeat(43)}&challenge=${challenge}`,
  ]
  expect(links.filter((link) => codeIn(link, request) !== null)).toEqual([])
})
