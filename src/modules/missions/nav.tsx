import { createContext, useContext } from 'react'

export type View =
  | { kind: 'dashboard' }
  | { kind: 'list'; filter?: string }
  | { kind: 'form'; id?: string }
  | { kind: 'mission'; id: string; /** open this step's document on arrival */ open?: number; /** arrive at the visit plan (a link from Bale) */ focus?: 'plan'; /** open this later form (return ticket, cancellation, …) */ req?: string }
  | { kind: 'interview'; id: string }
  | { kind: 'summary'; id: string }
  | { kind: 'report'; id: string }
  | { kind: 'findings' }
  | { kind: 'sets' }
  | { kind: 'plans' }
  | { kind: 'roles' }
  | { kind: 'rules' }
  | { kind: 'bale' }
  | { kind: 'costs' }
  | { kind: 'print'; id: string; doc: 'cost' | 'ticket'; req?: string }

export interface Nav {
  view: View
  go: (v: View) => void
}

export const NavContext = createContext<Nav>({ view: { kind: 'dashboard' }, go: () => undefined })
export const useNav = () => useContext(NavContext)
