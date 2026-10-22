type Search = Record<string, unknown>

export const caughtUpSearch = (search: Search): { next?: number } =>
  Number.isFinite(Number(search['next'])) ? { next: Number(search['next']) } : {}

export const topicsSearch = (search: Search): { deck?: string } =>
  typeof search['deck'] === 'string' ? { deck: search['deck'] } : {}

export const browseSearch = (search: Search): { q?: string } =>
  typeof search['q'] === 'string' ? { q: search['q'] } : {}
