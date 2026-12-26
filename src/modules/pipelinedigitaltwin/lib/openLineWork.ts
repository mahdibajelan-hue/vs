import { useModuleStore } from '../../../store/useModuleStore'

/** construction work is recorded once, in the execution module: opens its line workbench on the same project */
export const openLineWork = () => useModuleStore.getState().enterModule('execution', 'project', 'daily:line')
