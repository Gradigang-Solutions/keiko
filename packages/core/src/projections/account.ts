import { defineProjection } from './define.ts'
import type { AccountRow } from './tables.ts'

const empty: AccountRow = {
  id: 'device',
  userId: null,
  name: null,
  email: null,
  image: null,
  libraryUserId: null,
  offline: false,
}

/** Who uses this device (the local store's events only). */
export const accountProjection = defineProjection({
  name: 'account',
  version: 1,
  tables: ['account'],
  handles: ['AccountSignedIn', 'AccountSignedOut', 'OfflineChosen'],
  async apply(event, tables) {
    const row = (await tables.get('account', 'device')) ?? empty
    if (event.type === 'AccountSignedIn') {
      const { userId, name, email, image } = event.data
      await tables.put('account', {
        ...row,
        userId,
        name,
        email,
        image,
        libraryUserId: row.libraryUserId ?? userId,
      })
    } else if (event.type === 'AccountSignedOut') {
      await tables.put('account', { ...row, userId: null, name: null, email: null, image: null })
    } else {
      await tables.put('account', { ...row, offline: true })
    }
  },
})
