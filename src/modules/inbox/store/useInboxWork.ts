import { useMemo } from 'react'
import type { ModuleKey } from '../../../store/useModuleStore'
import { useCorStore } from '../../correspondence/store/useCorStore'
import { SOURCE_MODULE } from '../types'
import { selectVisible, useInboxStore } from './useInboxStore'

/** The person's waiting work, as module + project pairs — what the module badges count beside the bell's alerts. */
export function useInboxWork(): { module: ModuleKey; projectId: string | null }[] {
  const items = useInboxStore((s) => s.items)
  const snoozed = useInboxStore((s) => s.snoozed)
  const letters = useCorStore((s) => s.work)
  return useMemo(() => [...selectVisible({ items, snoozed }).map((i) => ({ module: SOURCE_MODULE[i.source], projectId: i.projectId })), ...letters.map((l) => ({ module: 'correspondence' as const, projectId: l.projectId }))], [items, snoozed, letters])
}
