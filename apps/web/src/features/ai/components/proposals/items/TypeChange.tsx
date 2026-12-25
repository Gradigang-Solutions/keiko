import type { ProposalItem, ProposalRow } from '@keiko/core'
import type { ItemImpact } from '../../../lib/types'
import { CommandCall } from '../CommandCall'
import { NoteField } from './NoteField'

const IMAGES_ONLY = new Set(['noteTypeId', 'files'])

const imagesAlone = (item: ProposalItem) =>
  Object.keys(item.params as object).every((key) => IMAGES_ONLY.has(key))

export function TypeChange({
  proposal,
  item,
  impact,
}: {
  proposal: ProposalRow
  item: ProposalItem
  impact: ItemImpact
}) {
  const { images } = impact
  const imagesOnly = images && imagesAlone(item)
  const merged = new Set(impact.merged)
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
      {proposal.items
        .filter((later) => merged.has(later.itemId) && !imagesAlone(later))
        .map((later) => (
          <CommandCall key={later.itemId} item={later} />
        ))}
    </>
  )
}
