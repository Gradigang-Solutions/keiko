import type { Fetch } from '@keiko/data'
import { messageOf } from '../errors'

const UNREACHABLE = 'ServerUnreachable'

export const unreachable = (error: unknown) => error instanceof Error && error.name === UNREACHABLE

export const serverFetch: Fetch = async (input, init) => {
  try {
    return await (globalThis as unknown as { fetch: Fetch }).fetch(input, init)
  } catch (error) {
    throw Object.assign(new Error(messageOf(error), { cause: error }), { name: UNREACHABLE })
  }
}
