import { create } from 'zustand'
import { todayTehran } from '../../../lib/today'
import { databaseChanged, supabase } from '../../../lib/supabaseClient'
import { demoFileUrl, useEpcStore } from '../../execution/store/useEpcStore'
import { isStyle, type Face, type Style } from '../../../../supabase/functions/esign/stampArt.ts'
import { jalaliText } from '../../execution/lib/periods'
import { curStream, isDetail, T } from '../words'

/** what waits for the approval stamp (AFD / AFC) or the operator's stamp, as the database plans it (execution/086) */
export interface StampDoc {
  id: string; no: string; title: string; rev: string; need: 'afd' | 'op' | null; frozen: boolean; path: string; bucket: string; pdf: boolean; on: string; by: string; tr: string | null
  op: { on: string; who: string; code: string; ref: string } | null
}
export interface Place { x: number; y: number; pages: 'all' | 'first' }
export interface StampPlan { may: boolean; docs: StampDoc[] }
export interface StampResult { done: string[]; failed: { no: string; why: string }[] }

const KEY = 'bd-stamp-place'
export const lastPlace = (): Place => { try { const p = JSON.parse(localStorage.getItem(KEY) ?? '') as Place; if (Number.isFinite(p.x) && Number.isFinite(p.y)) return { x: p.x, y: p.y, pages: p.pages === 'first' ? 'first' : 'all' } } catch { /* first time */ } return { x: 0, y: 0, pages: 'all' } }
const keep = (p: Place) => { try { localStorage.setItem(KEY, JSON.stringify(p)) } catch { /* this visit only */ } }

const STYLE = 'bd-stamp-style'
export const lastStyle = (): Style => { try { const s = localStorage.getItem(STYLE); return isStyle(s) ? s : 'flower' } catch { return 'flower' } }
export const STYLE_FA: Record<Style, { name: string; why: string }> = { flower: { name: 'گل و رمزینه', why: 'برای همهٔ مدارک' }, medal: { name: 'مدال گرد', why: 'گزارش‌ها و مشخصات فنی' }, band: { name: 'نوار اسکناسی', why: 'کنار جدول عنوان نقشه' } }
/** the stamp before it is made: the threads of the rosette and the code come from the server's key, at the moment of stamping */
export function faceOf(d: StampDoc, k: 'afd' | 'op'): Face {
  const detail = isDetail(), side = detail ? 'مشاور نظارت' : 'کارفرما', seed = Array.from({ length: 8 }, (_, i) => { let h = 7 + i * 131; for (const c of `${d.no}|${d.rev}|${k}`) h = (h * 31 + c.charCodeAt(0)) >>> 0; return (h % 997) / 996 }), url = `${location.origin}${import.meta.env.BASE_URL ?? '/'}?verify=ST-XXXXXXXXXX`
  return k === 'op' ? { k, mark: 'OPR', title: 'تأیید بهره‌بردار', en: 'Accepted by operator', doc: `${d.no} Rev ${d.rev}`, who: d.op?.who || 'نمایندهٔ بهره‌بردار', on: d.op ? jalaliText(d.op.on) : '', ref: d.op?.ref ? `نامهٔ ${d.op.ref}` : d.op?.code ?? '', url, seed }
    : { k, mark: detail ? 'AFC' : 'AFD', title: detail ? 'تأییدشده برای اجرا' : 'تأییدشده برای طراحی', en: detail ? 'Approved for construction' : 'Approved for design', doc: `${d.no} Rev ${d.rev}`, who: d.by ? `${d.by}، ${side}` : side, on: jalaliText(todayTehran()), ref: d.tr ?? '', url, seed }
}

export async function stampPlan(projectId: string, docs: string[] | null): Promise<StampPlan | string> {
  const { data, error } = await supabase.rpc(T('ex_bd_stamp_plan'), { p_project: projectId, p_docs: docs })
  return error ? (/does not exist|schema cache|could not find/i.test(error.message) ? 'درج الکترونیک مهر هنوز روی این سرور فعال نشده است؛ به‌روزرسانی پایگاه داده را اجرا کنید.' : /not_allowed/.test(error.message) ? 'برای این کار دسترسی ندارید.' : error.message) : data as StampPlan
}
const b64 = (u: Uint8Array) => { let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s) }
/** the server stamps the files, a few at a time; `tell` hears how many are done */
export async function putStamps(projectId: string, docs: StampDoc[], place: Place | null, tell?: (done: number) => void, styles?: Record<string, Style>): Promise<StampResult | string> {
  const out: StampResult = { done: [], failed: [] }; let rest = docs.map((d) => d.id)
  if (place) keep(place)
  if (styles) { const s = Object.values(styles)[0]; try { if (s) localStorage.setItem(STYLE, s) } catch { /* this visit only */ } }
  const demo: Record<string, string> = {} // the sample files of the demo project are shipped with the application, the server does not have them
  for (const d of docs) if (d.path.startsWith('demo/')) { try { const r = await fetch(demoFileUrl(d.path)); if (r.ok) demo[d.id] = b64(new Uint8Array(await r.arrayBuffer())) } catch { /* said by the server */ } }
  while (rest.length) {
    const now = rest.slice(0, 20), { data, error } = await supabase.functions.invoke('esign', { body: { action: 'stamp', stream: curStream(), projectId, docs: now, place, styles, site: `${location.origin}${import.meta.env.BASE_URL ?? '/'}`, files: Object.fromEntries(now.filter((x) => demo[x]).map((x) => [x, demo[x]])) } })
    if (error) { let m = error.message; try { m = ((await (error as { context?: Response }).context?.json()) as { error?: string })?.error ?? m } catch { /* keep */ } return out.done.length ? { ...out, failed: [...out.failed, { no: '', why: m }] } : m }
    const r = data as StampResult & { left: number }; databaseChanged()
    out.done.push(...r.done); out.failed.push(...r.failed); tell?.(out.done.length)
    const seen = r.done.length + r.failed.length
    rest = r.left > 0 && seen > 0 ? [...now.filter((x) => !r.done.includes(x) && !r.failed.some((f) => f.no === docs.find((d) => d.id === x)?.no)), ...rest.slice(20)] : rest.slice(20)
  }
  return out
}

/** the documents whose approved revision the operator has accepted, and the stamp that follows from it */
interface State {
  key: string; ok: Map<string, { on: string; who: string; code: string }>
  /** the documents the stamping dialog is open for; [] = everything that waits */
  open: string[] | null; show: (ids: string[] | null) => void
  load: (projectId: string) => Promise<void>
  /** adds the operator's stamp to the copies that miss it; nobody has to press anything */
  settle: (projectId: string, docs?: string[]) => Promise<void>
}
const tried = new Set<string>()
export const useStamps = create<State>()((set, get) => ({
  key: '', ok: new Map(), open: null, show: (open) => set({ open }),
  load: async (projectId) => {
    const key = `${curStream()}:${projectId}`
    if (get().key !== key) set({ key, ok: new Map(), open: null })
    const { data } = await supabase.rpc(T('ex_bd_op_ok'), { p_project: projectId })
    if (get().key !== key) return
    const rows = (data ?? []) as { doc_id: string; answered: string; who: string; code: string }[]
    set({ ok: new Map(rows.map((r) => [r.doc_id, { on: r.answered, who: r.who, code: r.code }])) })
    if (rows.length) await get().settle(projectId, rows.map((r) => r.doc_id))
  },
  settle: async (projectId, docs) => {
    const ids = (docs ?? [...get().ok.keys()]).filter((d) => !tried.has(`${curStream()}:${d}`)); if (!ids.length) return
    ids.forEach((d) => tried.add(`${curStream()}:${d}`)) // once a visit: a file that cannot be stamped is not tried again and again
    const plan = await stampPlan(projectId, ids); if (typeof plan === 'string') return
    const wait = plan.docs.filter((d) => d.need === 'op' && d.pdf); if (!wait.length) return
    const r = await putStamps(projectId, wait, null)
    if (typeof r !== 'string' && r.done.length) await useEpcStore.getState().fetchAll()
  },
}))
