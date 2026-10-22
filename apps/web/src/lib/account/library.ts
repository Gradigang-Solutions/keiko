// Named by a random id, not by account: a library made without an account becomes an account's
// when attached, without renaming anything.
export interface Library {
  id: string
  accountId: string | null
  createdAt: number
  openedAt: number
  profile: Profile | null
  name?: string | null
  startOffline?: boolean
}

export function libraryLabel(library: Library, unnamed: string): string {
  if (library.accountId !== null) return library.profile?.name || unnamed
  return library.name || library.profile?.name || unnamed
}

export interface Profile {
  name: string
  email: string | null
  image: string | null
}
