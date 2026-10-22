const typesByExtension: Record<string, string> = {
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  bmp: 'image/bmp',
  ico: 'image/x-icon',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  ogg: 'audio/ogg',
  oga: 'audio/ogg',
  opus: 'audio/ogg',
  wav: 'audio/wav',
  flac: 'audio/flac',
  mp4: 'video/mp4',
  webm: 'video/webm',
  pdf: 'application/pdf',
}

const untyped = (type: string) => type === '' || type === 'application/octet-stream'

// Browsers guess a PNG or JPEG from its bytes but draw an SVG only when typed `image/svg+xml`.
export async function typedBlob(blob: Blob, name?: string): Promise<Blob> {
  if (!untyped(blob.type)) return blob
  const extension = name?.split('.').at(-1)?.toLowerCase()
  const byName = extension ? typesByExtension[extension] : undefined
  if (byName) return new Blob([blob], { type: byName })
  const start = (await blob.slice(0, 1024).text()).trimStart().toLowerCase()
  if (start.startsWith('<svg') || (start.startsWith('<?xml') && start.includes('<svg'))) {
    return new Blob([blob], { type: 'image/svg+xml' })
  }
  return blob
}
