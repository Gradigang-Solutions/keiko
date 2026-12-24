import type { ProposalItem } from '@keiko/core'
import type { ItemImpact } from '../../../lib/types'
import { CommandCall } from '../CommandCall'
import { NoteField } from './NoteField'

const IMAGES_ONLY = new Set(['noteTypeId', 'files'])

export function TypeChange({ item, impact }: { item: ProposalItem; impact: ItemImpact }) {
  const { images } = impact
  const imagesOnly =
    images && Object.keys(item.params as object).every((key) => IMAGES_ONLY.has(key))
  return (
    <>
      {images && (
        <>
          {impact.kind === 'change' && (
            <span dir="auto" className="text-ui text-ink-3">
              {images.noteType}
            </span>
          )}
          {Object.keys(images.files).map((name) => (
            <NoteField key={name} files={images.files} source={`![](${name})`} size="ui" />
          ))}
        </>
      )}
      {impact.kind === 'change' && !imagesOnly && <CommandCall item={item} titled={false} />}
    </>
  )
}
