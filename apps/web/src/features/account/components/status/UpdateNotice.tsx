import { useEffect } from 'react'
import { markVersionSeen } from '../../lib/seenVersion'
import { MenuNotice, type MenuMessage } from './MenuNotice'

export function UpdateNotice({
  version,
  message,
  warn,
}: {
  version: string
  message: MenuMessage
  warn: boolean
}) {
  useEffect(() => markVersionSeen(version), [version])
  return <MenuNotice message={message} warn={warn} />
}
