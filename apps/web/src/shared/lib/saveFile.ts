import { saveBlob } from './native/saveBlob'

export async function saveFile(
  exports: { take(blobId: string): Promise<Blob | undefined> },
  file: { blobId: string; name: string; type: string },
): Promise<boolean> {
  const blob = await exports.take(file.blobId)
  if (!blob) throw new Error('The export isn’t on this device anymore')
  return saveBlob(new Blob([blob], { type: file.type }), file.name)
}
