import { useEffect, useMemo, useState } from 'react'
import { useMasterDataStore } from '../../../modules/masterdata/store/useMasterDataStore'
import { orderProjects, recentProjects } from './projectNav'
import { loadPickerProgress } from './pickerProgress'
import { syncRecentFromServer } from './projectVisits'
import type { PickerProgress } from './pickerProgressCore'

/** What both project pickers (phone cards, desktop network) read: the projects in visit order and where each one stands. */
export function usePickerProjects() {
  const loaded = useMasterDataStore((s) => s.loaded), projects = useMasterDataStore((s) => s.projects)
  // visit order: the local copy at once, then the server's (all devices) when it arrives
  const [recentIds, setRecentIds] = useState<string[]>(() => recentProjects())
  useEffect(() => { let alive = true; void syncRecentFromServer().then((ids) => { if (alive) setRecentIds(ids) }); return () => { alive = false } }, [])
  // lifecycle progress per project (Stage-Gate); undefined while loading, a map (possibly empty) once known
  const [progress, setProgress] = useState<Map<string, PickerProgress> | undefined>(undefined)
  const projectIds = useMemo(() => projects.map((p) => p.id), [projects])
  useEffect(() => {
    let alive = true
    loadPickerProgress(projectIds, (m) => { if (alive) setProgress(m) }, () => alive).then((m) => { if (alive) setProgress(m) }).catch(() => { if (alive) setProgress((m) => m ?? new Map()) })
    return () => { alive = false }
  }, [projectIds])
  const ordered = useMemo(() => orderProjects(projects, recentIds), [projects, recentIds])
  return { loaded, projects, recentIds, progress, ordered }
}
