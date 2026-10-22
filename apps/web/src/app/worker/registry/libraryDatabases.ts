import type { Library } from '@/shared/lib/account/library'

export const libraryDatabases = (library: Pick<Library, 'id'>) => ({
  // Named apart from the event-log database earlier versions kept, which is left alone.
  store: `/library-${library.id}-rows.sqlite`,
  backup: (id: string) => `/library-${library.id}-backup-${id}.sqlite`,
  ai: `/library-${library.id}-ai.sqlite`,
  filesDb: `/library-${library.id}-files.sqlite`,
  files: `files-${library.id}`,
})
