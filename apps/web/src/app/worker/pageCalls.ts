/// <reference lib="webworker" />
import type { UiService } from '@keiko/commands'
import { receiveError } from './protocol/errors'
import type { FromWorker, PageAnswer } from './protocol/messages'

export const post = (message: FromWorker) => postMessage(message)

let pageCalls = 0
const waiting = new Map<number, { resolve: (value: unknown) => void; reject: (e: Error) => void }>()

export function callPage(path: string[], args: unknown[], oneWay = false): Promise<unknown> {
  const id = ++pageCalls
  post({ type: 'pageCall', id, path, args, ...(oneWay ? { oneWay } : {}) })
  if (oneWay) return Promise.resolve()
  return new Promise((resolve, reject) => waiting.set(id, { resolve, reject }))
}

export function answered({ id, value, error }: PageAnswer) {
  const call = waiting.get(id)
  waiting.delete(id)
  if (error) call?.reject(receiveError(error))
  else call?.resolve(value)
}

// Kept from the page's last message: `ui.canGoBack` is synchronous.
let canGoBack = false
export const setCanGoBack = (value: boolean) => {
  canGoBack = value
}

export const ui: UiService = {
  navigate: (route) => void callPage(['ui', 'navigate'], [route], true),
  canGoBack: () => canGoBack,
  back: () => void callPage(['ui', 'back'], [], true),
  act: (action) => void callPage(['ui', 'act'], [action], true),
}
