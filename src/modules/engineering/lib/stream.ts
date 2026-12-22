/**
 * The engineering module serves two registers of the same document table: detailed engineering (default) and basic
 * design («مدیریت طراحی پایه»). The app wraps the pages in the stream it shows; the pages read their documents through
 * these hooks and save new ones into the same stream.
 */
import { createContext, useContext } from 'react'
import { useEpcStore } from '../../execution/store/useEpcStore'
import type { EngStream } from '../../execution/epcTypes'

export const EngStreamCtx = createContext<EngStream>('detail')
export const useEngStream = () => useContext(EngStreamCtx)
/** every document of the stream (all projects) */
export function useStreamDocs() {
  const stream = useEngStream()
  return useEpcStore((s) => (stream === 'basic' ? s.basicDocs : s.engDocs))
}
