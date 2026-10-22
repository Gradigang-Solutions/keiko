import { topicColor } from '@keiko/core'
import { ColorDot } from '../controls/ColorDot'

export function TopicDot({ path, className }: { path: string; className?: string }) {
  return (
    <ColorDot
      color={`var(--deck-${topicColor(path)}-dot)`}
      size={2}
      shape="square"
      {...(className === undefined ? {} : { className })}
    />
  )
}
