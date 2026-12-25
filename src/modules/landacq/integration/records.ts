import { useDeepLinkStore, useModuleStore, useProjectContextStore } from '../platform'
import type { TransferTarget } from '../types'

const MODULE_FOR_TARGET = { risk: 'risk', issue: 'issues', schedule: 'scheduling' } as const

/** Jump to the Risk / Issue record a parcel was handed over to, or — for the schedule early warning, a delay event in
 *  sch_delay_events — to the scheduling module's delay register («تحلیل تاخیرات») of the project. */
export function openRecord(target: TransferTarget, recordId: string, masterProjectId: string): void {
  useProjectContextStore.getState().setProject(masterProjectId)
  if (target !== 'schedule') useDeepLinkStore.getState().request({ module: target === 'issue' ? 'issues' : 'risk', recordId, masterProjectId })
  else try { sessionStorage.setItem('sch.openTab', 'delay'); sessionStorage.setItem('sch.openProject', masterProjectId) } catch { /* storage blocked: the module opens on its dashboard */ }
  useModuleStore.getState().enterModule(MODULE_FOR_TARGET[target])
}

export const TARGET_LABEL: Record<TransferTarget, string> = { risk: 'مدیریت ریسک', issue: 'مدیریت موانع و اقدامات', schedule: 'برنامه‌ریزی و کنترل زمان (تحلیل تاخیرات)' }
