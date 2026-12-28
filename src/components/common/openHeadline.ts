import { useNotificationStore, type AppNotification } from '../../store/useNotificationStore'
import { useModuleStore } from '../../store/useModuleStore'
import { useExecutionStore } from '../../modules/execution/store/useExecutionStore'
import { openInModule } from '../../modules/inbox/lib/openIn'
import type { InboxItem } from '../../modules/inbox/types'
import type { TabKey } from '../../modules/landacq/store/useLandStore'
import { deepLink, focusRow, goPlace, goRow, uuidIn } from '../../lib/openRecord'

type Place = [tab: string, sub?: string]

/** a notification's id starts with what it is about (see the my_*_notifications() functions); its record id follows */
const MATERIAL: Record<string, Place> = { 'mt-sd-': ['myTasks', 'inbox'], 'mt-sf-': ['packages', 'packages'], 'mt-sl-': ['progress', 'late'], 'mt-rq-': ['stock', 'vouchers'], 'mt-dc-': ['mto', 'discrepancy'], 'mt-ch-': ['mto', 'discrepancy'], 'mt-tx-': ['stock', 'vouchers'] }
const FINANCE: Record<string, Place> = { 'fg-': ['contracts', 'guarantees'], 'fc-': ['contracts', 'list'], 'fl-': ['contracts', 'claims'], 'fr-': ['contracts', 'claims'] }
const LAND: Record<string, TabKey> = { 'laa-': 'parcels', 'lap-': 'parcels', 'la-': 'parcels', 'lc-': 'crossings' }
const pick = <T,>(id: string, table: Record<string, T>): T | null => { for (const k of Object.keys(table).sort((a, b) => b.length - a.length)) if (id.startsWith(k)) return table[k]; return null }

/** open the one thing a notification is about: the record itself, or its page with its row marked */
export function openNotification(n: Pick<AppNotification, 'id' | 'module' | 'title' | 'recordId'>) {
  const id = uuidIn(n.recordId) ?? uuidIn(n.id)
  const pid = useNotificationStore.getState().projectOf[n.id] || null
  const m = n.module === 'taskissue' ? 'issues' : n.module
  if ((m === 'issues' || m === 'risk') && id && /^(im|nq|rm|rq)-/.test(n.id) && !/DEC-/.test(n.title)) return deepLink({ module: m, recordId: n.recordId ?? id })
  // a form of a mission («mst-<request>-<state>») opens itself; the mission's own ticket form is a step of its page
  if (m === 'missions' && n.recordId && n.id.startsWith('mst-')) return deepLink({ module: m, recordId: n.recordId, sub: uuidIn(n.id) ?? undefined })
  if ((m === 'missions' || m === 'change' || m === 'office') && id) return deepLink({ module: m, recordId: n.recordId ?? id })
  if (m === 'execution' && id) {
    if (n.id.startsWith('ex-rv-')) { useExecutionStore.getState().setFocus(id, 'review'); return useModuleStore.getState().activeModule === 'execution' ? undefined : useModuleStore.getState().enterModule('execution') }
    if (n.id.startsWith('ex-my-')) { useExecutionStore.getState().setFocus(id, 'daily'); return useModuleStore.getState().activeModule === 'execution' ? undefined : useModuleStore.getState().enterModule('execution') }
    if (n.id.startsWith('ex-gp-')) return goRow('execution', 'gaps', undefined, id, pid)
    if (n.id.startsWith('ex-qc-')) { useModuleStore.getState().enterModule('weldqc', undefined, 'ncr'); return focusRow(id) }
  }
  if (m === 'material') { const p = pick(n.id, MATERIAL); if (p) return goRow('material', p[0], p[1], id, pid) }
  if (m === 'finance') { const p = pick(n.id, FINANCE); if (p) return n.id.startsWith('fc-') ? openCertificate(id, pid) : goRow('finance', p[0], p[1], id, pid) }
  if (m === 'engineering' && id) return goRow('engineering', 'my', undefined, id, pid)
  if (m === 'landacq') {
    const tab = pick(n.id, LAND)
    if (tab) {
      // land acquisition keeps its tab in its own store (not in the address)
      void import('../../modules/landacq/store/useLandStore').then(({ useLandStore }) => {
        useLandStore.getState().setTab(tab)
        if (useModuleStore.getState().activeModule !== 'landacq') useModuleStore.getState().enterModule('landacq')
        focusRow(id)
      })
      return
    }
  }
  goPlace(m)
}

/** open the one thing an inbox item waits on: the record, or its page with its row marked */
export function openWork(w: InboxItem) {
  const id = w.refId || null
  if (w.source === 'material') {
    const p: Place = w.kind === 'sign' || w.kind === 'txn' ? ['stock', 'vouchers'] : w.kind === 'discrepancy' || w.kind === 'change' ? ['mto', 'discrepancy'] : w.kind === 'stage' ? ['myTasks', 'inbox'] : ['packages', 'packages']
    return goRow('material', p[0], p[1], id, w.projectId)
  }
  if (w.source === 'finance') {
    if (w.kind === 'fin_certify' || w.kind === 'fin_pay') return openCertificate(id, w.projectId)
    const p: Place = w.kind === 'fin_guarantee' ? ['contracts', 'guarantees'] : ['contracts', 'claims']
    return goRow('finance', p[0], p[1], id, w.projectId)
  }
  if (w.source === 'execution' && w.kind === 'gap') return goRow('execution', 'gaps', undefined, id, w.projectId)
  openInModule(w)
  focusRow(id)
}

/** a payment certificate lives inside its contract's file: open the contract from the register, then mark the certificate */
function openCertificate(certId: string | null, projectId: string | null) {
  void import('../../modules/finance/store/useFinanceStore').then(({ useFinanceStore }) => {
    const c = certId ? useFinanceStore.getState().certificates.find((x) => x.id === certId) : null
    goRow('finance', 'contracts', 'list', [c?.contractId ?? null, c ? 'contract-tab:bill' : null, certId], projectId)
  })
}
