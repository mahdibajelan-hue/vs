import { create } from 'zustand'
import { supabase } from '../../../lib/supabaseClient'
import { useSystemStore } from '../../../store/useSystemStore'
import { onScopeChange } from '../../../lib/projectScope'
import { explainExecutionError } from '../lib/errors'
import type { Draft, LibItem } from './book'
import type { Lesson, LibRule, Mode, RowWork, SurchargeUse } from './plan'

export interface LibBook { id: string; discipline: string; title: string; year: number | null; note: string; status: 'active' | 'superseded'; source: string; previousId: string | null; createdAt: string; count: number }
type Row = Record<string, unknown> & { id: string }
const n = (v: unknown) => Number(v) || 0, t = (v: unknown) => String(v ?? '')
const itemOf = (r: Row): LibItem => ({ id: r.id, sort: n(r.sort), itemNo: t(r.item_no), spec: t(r.spec), chapter: t(r.chapter), chapterNo: t(r.chapter_no), description: t(r.description), unit: t(r.unit), unitPrice: n(r.unit_price), starred: !!r.starred, kind: r.kind as LibItem['kind'], parents: (r.parents as string[]) ?? [], surchargePct: r.surcharge_pct == null ? null : n(r.surcharge_pct), condition: t(r.condition), doubt: t(r.doubt) })
const rowOf = (i: LibItem) => ({ sort: i.sort, item_no: i.itemNo, spec: i.spec, chapter: i.chapter, chapter_no: i.chapterNo, description: i.description, unit: i.unit, unit_price: i.unitPrice, starred: i.starred, kind: i.kind, parents: i.parents, surcharge_pct: i.surchargePct, condition: i.condition, doubt: i.doubt })
const ruleOf = (r: Row): LibRule => ({ id: r.id, source: t(r.source), family: t(r.family), unit: t(r.unit), factor: n(r.factor) || 1, perLine: !!r.per_line, codes: (r.codes as string[]) ?? [], sample: t(r.sample), origin: t(r.origin), used: n(r.used) })
/** true when the database refused: the person is told, and the caller stops */
const failed = (what: string, e: { message: string; code?: string } | null): boolean => { if (!e) return false; useSystemStore.getState().setStorageError(`${what} انجام نشد: ${explainExecutionError(e as never)}`); return true }

interface State {
  loaded: boolean; failed: boolean; editor: boolean; books: LibBook[]; items: Record<string, LibItem[]>; rules: LibRule[]
  /** one project's own choices */ project: string | null; works: RowWork[]; uses: SurchargeUse[]
  load: () => Promise<void>; loadItems: (book: string) => Promise<LibItem[]>; loadProject: (project: string) => Promise<void>
  addBook: (d: Draft, o: { title: string; discipline: string; year: number | null; source: string; previousId?: string | null }) => Promise<string | null>
  editBook: (id: string, p: Partial<Pick<LibBook, 'title' | 'discipline' | 'year' | 'status'>>) => Promise<boolean>; removeBook: (id: string) => Promise<boolean>
  editItem: (book: string, id: string, p: Partial<LibItem>) => Promise<boolean>; removeItem: (book: string, id: string) => Promise<boolean>
  removeRule: (id: string) => Promise<boolean>; learn: (project: string, xs: Lesson[]) => Promise<void>
  saveWorks: (project: string, xs: RowWork[]) => Promise<boolean>; dropWork: (activityId: string) => Promise<boolean>
  saveUse: (project: string, u: { activityId: string; mode: Mode; share?: number; note?: string }) => Promise<boolean>
}

export const usePriceLib = create<State>((set, get) => ({
  loaded: false, failed: false, editor: false, books: [], items: {}, rules: [], project: null, works: [], uses: [],
  load: async () => {
    const [b, r, e] = await Promise.all([supabase.from('ex_lib_books').select('*, ex_lib_items(count)').order('created_at', { ascending: false }), supabase.from('ex_lib_rules').select('*').eq('active', true).order('used', { ascending: false }), supabase.rpc('ex_lib_editor')])
    if (b.error || r.error) { set({ failed: true }); return }
    set({ loaded: true, failed: false, editor: e.data === true, rules: (r.data as Row[]).map(ruleOf), books: (b.data as Row[]).map((x) => ({ id: x.id, discipline: t(x.discipline), title: t(x.title), year: x.year == null ? null : n(x.year), note: t(x.note), status: x.status as LibBook['status'], source: t(x.source), previousId: (x.previous_id as string) ?? null, createdAt: t(x.created_at), count: n((x.ex_lib_items as { count: number }[])?.[0]?.count) })) })
  },
  loadItems: async (book) => {
    const have = get().items[book]; if (have) return have
    const { data, error } = await supabase.from('ex_lib_items').select('*').eq('book_id', book).order('sort').order('id')
    if (failed('خواندن ردیف‌های فهرست‌بها', error)) return []
    const xs = (data as Row[]).map(itemOf); set((s) => ({ items: { ...s.items, [book]: xs } })); return xs
  },
  loadProject: async (project) => {
    const [w, u] = await Promise.all([supabase.from('ex_row_works').select('*').eq('project_id', project).order('activity_id'), supabase.from('ex_surcharge_use').select('*').eq('project_id', project).order('activity_id')])
    if (w.error || u.error) { set({ project: null, failed: true }); return }
    set({ project, works: (w.data as Row[]).map((r) => ({ activityId: t(r.activity_id), work: t(r.work), origin: r.origin as RowWork['origin'] })), uses: (u.data as Row[]).map((r) => ({ activityId: t(r.activity_id), mode: r.mode as Mode, share: n(r.share) || 1, note: t(r.note) })) })
  },
  addBook: async (d, o) => {
    const { data, error } = await supabase.from('ex_lib_books').insert({ title: o.title, discipline: o.discipline, year: o.year, source: o.source, previous_id: o.previousId ?? null }).select('id').single()
    if (failed('ساخت فهرست‌بها در مرجع', error)) return null
    const id = (data as { id: string }).id, seen = new Set<string>(), rows = d.items.filter((i) => { const k = `${i.itemNo}|${i.spec}`; return !seen.has(k) && !!seen.add(k) }).map((i) => ({ book_id: id, ...rowOf(i) }))
    for (let i = 0; i < rows.length; i += 400) {
      const r = await supabase.from('ex_lib_items').insert(rows.slice(i, i + 400))
      // half a price list is worse than none
      if (failed('ذخیرهٔ ردیف‌های فهرست‌بها', r.error)) { await supabase.from('ex_lib_books').delete().eq('id', id); await get().load(); return null }
    }
    if (o.previousId) await supabase.from('ex_lib_books').update({ status: 'superseded' }).eq('id', o.previousId)
    await get().load(); return id
  },
  editBook: async (id, p) => { const { error } = await supabase.from('ex_lib_books').update(p).eq('id', id); if (failed('ویرایش فهرست‌بها', error)) return false; set((s) => ({ books: s.books.map((b) => (b.id === id ? { ...b, ...p } : b)) })); return true },
  removeBook: async (id) => { const { error } = await supabase.from('ex_lib_books').delete().eq('id', id); if (failed('حذف فهرست‌بها', error)) return false; set((s) => { const items = { ...s.items }; delete items[id]; return { books: s.books.filter((b) => b.id !== id), items } }); return true },
  editItem: async (book, id, p) => {
    const old = get().items[book]?.find((i) => i.id === id); if (!old) return false
    const next = { ...old, ...p }, { error, data } = await supabase.from('ex_lib_items').update({ ...rowOf(next), updated_at: new Date().toISOString() }).eq('id', id).select('id')
    if (failed('ویرایش ردیف', error ?? (data?.length ? null : { message: 'permission denied', code: '42501' }))) return false
    set((s) => ({ items: { ...s.items, [book]: s.items[book].map((i) => (i.id === id ? next : i)) } })); return true
  },
  removeItem: async (book, id) => { const { error } = await supabase.from('ex_lib_items').delete().eq('id', id); if (failed('حذف ردیف', error)) return false; set((s) => ({ items: { ...s.items, [book]: s.items[book].filter((i) => i.id !== id) } })); return true },
  removeRule: async (id) => { const { error } = await supabase.from('ex_lib_rules').delete().eq('id', id); if (failed('حذف الگو', error)) return false; set((s) => ({ rules: s.rules.filter((r) => r.id !== id) })); return true },
  learn: async (project, xs) => {
    if (!xs.length) return
    const { error } = await supabase.rpc('ex_lib_learn', { p_project: project, p_rules: xs.slice(0, 500) })
    if (failed('افزودن به الگوی مشترک', error)) return
    const { data } = await supabase.from('ex_lib_rules').select('*').eq('active', true).order('used', { ascending: false }); if (data) set({ rules: (data as Row[]).map(ruleOf) })
  },
  saveWorks: async (project, xs) => {
    if (!xs.length) return true
    const { error } = await supabase.from('ex_row_works').upsert(xs.map((x) => ({ activity_id: x.activityId, project_id: project, work: x.work, origin: x.origin })), { onConflict: 'activity_id' })
    if (failed('ذخیرهٔ نام کار ردیف‌ها', error)) return false
    const ids = new Set(xs.map((x) => x.activityId)); set((s) => ({ works: [...s.works.filter((w) => !ids.has(w.activityId)), ...xs] })); return true
  },
  dropWork: async (id) => { const { error } = await supabase.from('ex_row_works').delete().eq('activity_id', id); if (failed('حذف نام کار ردیف', error)) return false; set((s) => ({ works: s.works.filter((w) => w.activityId !== id) })); return true },
  saveUse: async (project, u) => {
    const use = { activityId: u.activityId, mode: u.mode, share: u.share ?? 1, note: u.note ?? '' }
    const { error } = await supabase.from('ex_surcharge_use').upsert({ activity_id: use.activityId, project_id: project, mode: use.mode, share: use.share, note: use.note }, { onConflict: 'activity_id' })
    if (failed('ذخیرهٔ وضعیت اضافه‌بها', error)) return false
    set((s) => ({ uses: [...s.uses.filter((x) => x.activityId !== u.activityId), use] })); return true
  },
}))
// another account or project never sees the last one's choices
onScopeChange(() => usePriceLib.setState({ project: null, works: [], uses: [] }))
