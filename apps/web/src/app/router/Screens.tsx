import { Outlet } from '@tanstack/react-router'
import { Fragment, useSyncExternalStore } from 'react'
import { Surfaces } from '../Surfaces'
import { onRenew, round } from './renewScreens'

export function Screens() {
  return (
    <Fragment key={useSyncExternalStore(onRenew, round)}>
      <Outlet />
      <Surfaces />
    </Fragment>
  )
}
