import { topicColor } from '@keiko/core'
import { ColorDot } from './controls/ColorDot'

export function TopicDot({
  path,
  size = 2,
  className,
}: {
  path: string
  size?: 2 | 3
  className?: string
}) {
  return (
    <ColorDot
      color={`var(--deck-${topicColor(path)}-dot)`}
      size={size}
      shape="square"
      {...(className === undefined ? {} : { className })}
    />
  )
}
