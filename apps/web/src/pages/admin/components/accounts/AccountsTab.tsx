import { useState } from 'react'
import { AccountsTable } from './AccountsTable'
import { StorageGroup } from './StorageGroup'

export function AccountsTab() {
  const [refresh, setRefresh] = useState(0)
  return (
    <>
      <StorageGroup onChange={() => setRefresh((count) => count + 1)} />
      <AccountsTable refresh={refresh} />
    </>
  )
}
