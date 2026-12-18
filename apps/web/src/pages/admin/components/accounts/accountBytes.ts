import type { AdminAccount } from '@keiko/data'

export const accountBytes = (account: AdminAccount) =>
  account.libraryBytes + (account.fileBytes ?? 0)
