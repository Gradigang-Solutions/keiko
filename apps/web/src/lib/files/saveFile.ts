export async function saveFile(
  exports: { take(blobId: string): Promise<Blob | undefined> },
  file: { blobId: string; name: string; type: string },
) {
  const blob = await exports.take(file.blobId)
  if (!blob) throw new Error('The export isn’t on this device anymore')
  const url = URL.createObjectURL(new Blob([blob], { type: file.type }))
  const link = document.createElement('a')
  link.href = url
  link.download = file.name
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
