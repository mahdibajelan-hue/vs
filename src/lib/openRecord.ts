import { useModuleStore, type ModuleKey } from '../store/useModuleStore'
import { useDeepLinkStore, type DeepLink } from '../store/useDeepLinkStore'
import { useProjectContextStore } from '../store/useProjectContextStore'
import { openPlace } from './urlState'

/**
 * «open that one thing»: a headline of the module bar, a notification or an inbox item names one record. Modules that
 * can open a record by themselves (issues, risks, changes, missions, the office, execution reports) get a deep link;
 * the others are taken to the page where that record is decided, and the record's row there is scrolled to, marked
 * and, when the row opens it, opened. Rows say who they are with `data-rec="<id>"` (see focusRow).
 */

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i
export const uuidIn = (s: string | null | undefined) => (s ? s.match(UUID)?.[0] ?? null : null)

/** go to a module page (tab / sub-view), on the record's project when it has one: the module mounts again on that page */
export function goPlace(module: ModuleKey, tab?: string, sub?: string, projectId?: string | null) {
  const st = useModuleStore.getState()
  const ctx = useProjectContextStore.getState()
  if (projectId && ctx.projectId !== projectId) ctx.setProject(projectId)
  const w = st.activeModule === module ? st.workspace : null
  st.enterModule(module, undefined, tab ? (sub ? `${tab}:${sub}` : tab) : undefined)
  if (!tab) return
  const p = projectId ?? (w === 'project' ? ctx.projectId ?? '' : '')
  openPlace({ module, radar: false, tab, sub: sub ?? '', p: p ?? '', r: '', w: w ?? '' })
}

/** ask a module that opens records by itself to open one */
export function deepLink(link: DeepLink) {
  useDeepLinkStore.getState().request(link)
  useModuleStore.getState().enterModule(link.module as ModuleKey)
}

let watch: { timer: number } | null = null
/**
 * Wait (up to ~10 s each, while the page loads its data) for the row of a record, then scroll it into view, mark it for
 * a moment and open it when the row is the record's opener (`data-rec-open`). Several ids are followed in turn: the
 * contract's row opens the contract, then the certificate's row inside it is marked.
 */
export function focusRow(ids: string | null | (string | null)[]) {
  if (watch) { clearInterval(watch.timer); watch = null }
  const queue = (Array.isArray(ids) ? ids : [ids]).filter((x): x is string => !!x)
  if (!queue.length || typeof document === 'undefined') return
  let started = Date.now()
  const t = window.setInterval(() => {
    const id = queue[0]
    const el = document.querySelector<HTMLElement>(`[data-rec~="${CSS.escape(id)}"]`)
    if (el) {
      queue.shift(); started = Date.now()
      el.scrollIntoView({ block: 'center', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
      el.classList.remove('rec-flash'); void el.offsetWidth; el.classList.add('rec-flash')
      setTimeout(() => el.classList.remove('rec-flash'), 2600)
      const opener = el.matches('[data-rec-open]') ? el : el.querySelector<HTMLElement>('[data-rec-open]')
      if (opener) opener.click()
    }
    if (!queue.length || Date.now() - started > 10000) { clearInterval(t); watch = null }
  }, 250)
  watch = { timer: t }
}

/** a page of a module (on the record's project), then its record's row */
export function goRow(module: ModuleKey, tab: string | undefined, sub: string | undefined, ids: string | null | (string | null)[], projectId?: string | null) {
  goPlace(module, tab, sub, projectId)
  focusRow(ids)
}
