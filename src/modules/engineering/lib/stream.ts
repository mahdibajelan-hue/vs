/**
 * The engineering module serves two registers of the same document table: detailed engineering (default) and basic
 * design («مدیریت طراحی پایه»). The app wraps the pages in the stream it shows; the pages read their documents through
 * these hooks and save new ones into the same stream.
 */
import { createContext, useCallback, useContext, useMemo } from 'react'
import { useEpcStore } from '../../execution/store/useEpcStore'
import { officialDocs, type EngStream } from '../../execution/epcTypes'
import { say } from './roles'

export const EngStreamCtx = createContext<EngStream>('detail')
export const useEngStream = () => useContext(EngStreamCtx)
/** the parties' names in this register: contractor ↔ supervision consultant, or in basic design the design consultant ↔ the employer */
export function useWords() {
  const stream = useEngStream()
  return useCallback((t: string) => say(stream, t), [stream])
}
/** every document of the stream (all projects); basic design as its approved list has it */
export function useStreamDocs() {
  const stream = useEngStream()
  const rows = useRegisterDocs()
  return useMemo(() => (stream === 'basic' ? officialDocs(rows) : rows), [stream, rows])
}
/** the register itself, with the changes of an open revision of the list */
export function useRegisterDocs() {
  const stream = useEngStream()
  return useEpcStore((s) => (stream === 'basic' ? s.basicDocs : s.engDocs))
}
