import type { RebuildProgress } from '@keiko/core'
import type { ReadSource } from '@/shared/lib/device/types'
import type { SentError } from './errors'

export interface Call {
  type: 'call'
  id: number
  path: string[]
  args: unknown[]
  long?: boolean
}

interface Abort {
  type: 'abort'
  id: number
}

export interface PageAnswer {
  type: 'pageAnswer'
  id: number
  value?: unknown
  error?: SentError
}

interface PageState {
  type: 'pageState'
  canGoBack: boolean
}

interface Start {
  type: 'start'
}

export type ToWorker = Call | Abort | PageAnswer | PageState | Start

export interface Answer {
  type: 'answer'
  id: number
  value?: unknown
  error?: SentError
}

interface CallProgress {
  type: 'progress'
  id: number
  progress: { done: number; total?: number; message?: string }
}

export interface Changed {
  type: 'changed'
  tables: ReadSource[]
  reset: boolean
}

export interface Event {
  type: 'event'
  topic: 'run' | 'activity' | 'download' | 'sync' | 'answer'
  payload: unknown
}

export interface PageCall {
  type: 'pageCall'
  id: number
  path: string[]
  args: unknown[]
  oneWay?: boolean
}

interface Started {
  type: 'started'
  device?: DeviceInfo
  error?: SentError
}
interface StartProgress {
  type: 'startProgress'
  progress: RebuildProgress
}

export type FromWorker =
  Answer | CallProgress | Changed | Event | PageCall | Started | StartProgress

export interface DeviceInfo {
  deviceId: string
  library: {
    id: string
    accountId: string | null
    createdAt: number
    openedAt: number
    profile: { name: string; email: string | null; image: string | null } | null
  }
}
