import { createContext, useContext } from 'react'

/** Opens a proposed deck in the panel; null where there's no panel (phone, Pending changes). */
export const DeckPanelContext = createContext<((proposalId: string) => void) | null>(null)

export const useOpenDeckPanel = () => useContext(DeckPanelContext)
