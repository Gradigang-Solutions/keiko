import { shell } from './shell'

const PIECE = 192 * 1024
const LINK_MS = 60_000

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), LINK_MS)
}

const base64Of = (piece: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.addEventListener('load', () => {
      const url = reader.result as string
      resolve(url.slice(url.indexOf(',') + 1))
    })
    reader.addEventListener('error', () => reject(reader.error ?? new Error('Unreadable file')))
    reader.readAsDataURL(piece)
  })

export async function saveBlob(blob: Blob, name: string): Promise<boolean> {
  const app = shell()
  if (!app) {
    download(blob, name)
    return true
  }
  const { id } = await app.startSave()
  try {
    for (let at = 0; at < blob.size; at += PIECE) {
      // react-doctor-disable-next-line react-doctor/async-await-in-loop -- the pieces are appended in order
      await app.addToSave({ id, piece: await base64Of(blob.slice(at, at + PIECE)) })
    }
    const { saved } = await app.finishSave({ id, name })
    return saved
  } catch (error) {
    await app.dropSave({ id }).catch(console.error)
    throw error
  }
}

export async function openBlob(blob: Blob, name: string): Promise<void> {
  if (shell()) {
    await saveBlob(blob, name)
    return
  }
  const url = URL.createObjectURL(blob)
  window.open(url, '_blank', 'noopener')
  setTimeout(() => URL.revokeObjectURL(url), LINK_MS)
}
