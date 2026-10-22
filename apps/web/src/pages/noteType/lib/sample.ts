import { clozeFieldNames, type NoteType } from '@keiko/core'
import type { FaceSource } from '@/shared/lib/cards/face/renderFaces'

export const SAMPLE_PICTURE =
  'data:image/svg+xml,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="220" height="130" viewBox="0 0 220 130"><defs><pattern id="s" width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="14" height="14" fill="#F3F3F0"/><rect width="7" height="14" fill="#EEEDEA"/></pattern></defs><rect width="220" height="130" rx="10" fill="url(#s)"/><g fill="none" stroke="#A3A3AB" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" transform="translate(97 52)"><rect x="0" y="2" width="26" height="20" rx="3"/><circle cx="8" cy="9" r="2.2"/><path d="M26 18l-7-7-11 11"/></g></svg>`,
  )

export function sampleSound(): string {
  const rate = 8000
  const samples = Math.round(rate * 0.4)
  const bytes = new Uint8Array(44 + samples)
  const view = new DataView(bytes.buffer)
  const text = (at: number, value: string) =>
    [...value].forEach((char, i) => view.setUint8(at + i, char.charCodeAt(0)))
  text(0, 'RIFF')
  view.setUint32(4, 36 + samples, true)
  text(8, 'WAVEfmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, rate, true)
  view.setUint32(28, rate, true)
  view.setUint16(32, 1, true)
  view.setUint16(34, 8, true)
  text(36, 'data')
  view.setUint32(40, samples, true)
  for (let i = 0; i < samples; i++) {
    const fade = 1 - i / samples
    view.setUint8(44 + i, 128 + Math.round(60 * fade * Math.sin((2 * Math.PI * 660 * i) / rate)))
  }
  return `data:audio/wav;base64,${btoa(String.fromCharCode(...bytes))}`
}

const PICTURE_FIELD = /image|picture|photo|img|diagram|drawing|stroke|figure/i
const SOUND_FIELD = /audio|sound|voice|pronunciation|recording/i

export function sampleNote(
  noteType: NoteType,
  word: (field: string) => string,
): FaceSource['note'] {
  // Deletions go in the fields the template reads them from, or the first field.
  const clozed = new Set(
    noteType.kind === 'cloze' && noteType.templates[0]
      ? clozeFieldNames(noteType.templates[0].front)
      : [],
  )
  const clozeField = (field: NoteType['fields'][number]) =>
    noteType.kind === 'cloze' &&
    (clozed.size > 0 ? clozed.has(field.name) : field === noteType.fields[0])
  const fields: Record<string, string> = {}
  for (const field of noteType.fields) {
    fields[field.id] = PICTURE_FIELD.test(field.name)
      ? '<img src="keiko-sample-picture.svg">'
      : SOUND_FIELD.test(field.name)
        ? '[sound:keiko-sample-sound.wav]'
        : clozeField(field)
          ? `${word(field.name)} {{c1::${word('cloze')}}}`
          : word(field.name)
  }
  return { fields, tags: [] }
}
