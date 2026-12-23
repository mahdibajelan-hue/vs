import { useMemo } from 'react'
import { useExecutionStore } from '../execution/store/useExecutionStore'
import { dayCounter, ruleOf } from './turnCore'

/** the project's deadlines and its counter of days */
export function useTurnRule(projectId: string) {
  const s = useExecutionStore((x) => x.settings(projectId))
  const key = JSON.stringify(ruleOf(s))
  return useMemo(() => { const { rule, lim } = JSON.parse(key) as ReturnType<typeof ruleOf>; return { rule, lim, days: dayCounter(rule), unit: rule.mode === 'work' ? 'روز کاری' : 'روز' } }, [key])
}
