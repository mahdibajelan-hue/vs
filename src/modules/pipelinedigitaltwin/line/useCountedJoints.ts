import { useMemo } from 'react'
import { todayTehran } from '../../../lib/today'
import type { Joint } from '../types'
import { usePdtStore } from '../store/usePdtStore'
import { countJoints } from './counted'
import { dayOf } from './lineModel'

/** the joints of the open project as its figures count them (counted.ts) */
export function useCountedJoints(): Joint[] {
  const joints = usePdtStore((s) => s.joints), field = usePdtStore((s) => s.field)
  return useMemo(() => countJoints(joints, field, dayOf(todayTehran())), [joints, field])
}
