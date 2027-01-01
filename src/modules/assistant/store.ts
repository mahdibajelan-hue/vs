import { create } from 'zustand'
import { supabase } from '../../lib/supabaseClient'
import { viewAs } from '../../lib/viewAs'
import { PROJECT_SCOPED_MODULES, useModuleStore } from '../../store/useModuleStore'
import { useProjectContextStore } from '../../store/useProjectContextStore'
import { useAuthStore } from '../../store/useAuthStore'
import { nearProjects, sizes } from './lib/hearing'
import type { Reply } from './lib/answer'
import type { MemberDomain } from './lib/metrics'
import type { Context, Named, Plan } from './lib/plan'
import { useRadin } from './figure/stand'
import { useSound } from './useSpeech'

/** the engine is loaded with the first question, not with the app */
const kit = () => import('./lib/kit')

export interface Me { domains: MemberDomain[]; channels: ('text' | 'voice' | 'neda')[]; day_max: number; until: string | null; reason: string; by: string | null }
export interface Turn { id: number; q: string; channel: 'text' | 'voice'; reply: Reply | null; error: string; plan: Plan | null }
const REFUSED: Record<string, string> = { not_member: 'عضویت شما در دستیار تمام شده یا برداشته شده است.', channel_closed: 'این راه پرسیدن برای شما باز نیست.', limit_day: 'سهم پرسش امروز شما تمام شده است؛ فردا دوباره بپرسید.' }

interface S {
  /** undefined: not asked yet; null: not a member */
  me: Me | null | undefined
  open: boolean
  busy: boolean
  turns: Turn[]
  /** the last answer that took the person to another page */
  moved: number
  setOpen: (v: boolean) => void
  whoAmI: () => Promise<void>
  ask: (q: string, channel?: Turn['channel'], how?: { plan?: Plan; fresh?: boolean; /** which of the two is asked */ who?: 'avid' | 'radin' }) => Promise<void>
  clear: () => void
  reset: () => void
}
/** 0 to 23 in Tehran */
export const tehranHour = () => Number(new Date().toLocaleString('en-GB', { hour: '2-digit', hour12: false, timeZone: 'Asia/Tehran' })) % 24
/** where the person stands, for «open the dashboard» and «only the critical ones» */
const at = () => { const m = useModuleStore.getState(); return { module: m.activeModule, project: here()?.projects[0] ?? null } }
/** he unrolls his drawing and looks into it before he answers */
const CURVED = new Set(['project', 'deviations'])
const LOOKS_MS = 1500, looks = () => !window.matchMedia('(prefers-reduced-motion: reduce)').matches
let n = 0, asked: Promise<void> | null = null, names: Named[] = []

/** the model is asked only for a plan, and only about a question the rules did not understand */
async function planByModel(q: string): Promise<Plan | null> {
  const { TOOLS, METRICS, checkPlan } = await kit(), alias = new Map(names.map((p, i) => [`P${i + 1}`, p]))
  const { data, error } = await supabase.functions.invoke('farin-assistant', { body: { q, tools: Object.entries(TOOLS).filter(([k]) => k !== 'command'), figures: Object.values(METRICS).map((m) => [m.id, m.label]), projects: [...alias].map(([k, p]) => [k, p.short ? `${p.name} (${p.short})` : p.name]) } })
  const raw = (data as { plan?: Record<string, unknown> } | null)?.plan; if (error || !raw) return null
  return checkPlan({ ...raw, projects: (Array.isArray(raw.projects) ? raw.projects : []).map((k) => alias.get(String(k))?.id ?? '') }, names)
}
/** the project whose room the person stands in, or that is chosen on the projects' page, is meant when none is named */
function here(): Context | null {
  const m = useModuleStore.getState(), p = useProjectContextStore.getState().projectId
  const room = m.activeModule ? m.workspace === 'project' && PROJECT_SCOPED_MODULES.has(m.activeModule) : m.radarOpen
  return p && room ? { projects: [p], tool: null } : null
}

export const useAssistant = create<S>()((set, get) => ({
  me: undefined, open: false, busy: false, turns: [], moved: 0,
  setOpen: (open) => set({ open }),
  whoAmI: () => (asked ??= (async () => {
    if (viewAs) return set({ me: null })
    const { data, error } = await supabase.rpc('asst_me')
    set({ me: error ? null : (data as Me | null) }); if (error) asked = null
  })()),
  ask: async (text, channel = 'text', how = {}) => {
    const q = (channel === 'voice' ? sizes(text) : text).replace(/\s+/g, ' ').trim().slice(0, 500), me = get().me
    if (!q || !me || get().busy) return
    const id = ++n, began = Date.now(), put = (t: Partial<Turn>) => set((s) => ({ turns: s.turns.map((x) => (x.id === id ? { ...x, ...t } : x)) }))
    const before = [...get().turns].reverse().find((t) => t.reply && t.reply.context.projects.length)?.reply?.context ?? null, last = [...get().turns].reverse().find((t) => t.reply)?.reply?.context ?? null
    set((s) => ({ busy: true, turns: [...s.turns.slice(-29), { id, q, channel, reply: null, error: '', plan: null }] }))
    try {
      const { answer, gather, planOf, projectNames } = await kit()
      if (!names.length) names = await projectNames()
      let plan = how.plan ?? planOf(q, names, last?.projects.length ? last : before ?? here(), at())
      if (!plan.sure) plan = (await planByModel(q).catch(() => null)) ?? plan
      // a name that was heard wrong: the nearest projects are offered, none is guessed
      if (channel === 'voice' && !how.plan && !plan.projects.length && !plan.choices?.length && /پروژه|خط |ایستگاه/.test(q) && !/همه|کدام|کدوم/.test(q)) { const near = nearProjects(q, names); if (near.length) plan = { ...plan, choices: near } }
      if (plan.tool === 'chat') { put({ plan, reply: answer(plan, { today: '', names, pages: [], talk: { who: how.who ?? 'avid', hour: tehranHour(), name: useAuthStore.getState().profile?.fullName ?? '', turn: id } }) }); return }
      // Avid draws the curve of one project: its reading, the longest part, begins with the question
      if (how.who === 'avid' && me.domains.includes('project') && CURVED.has(plan.tool) && plan.projects.length === 1 && !plan.choices?.length) void import('../epc/loadEpcCurves').then((m) => m.loadEpcCurves(plan.projects[0])).catch(() => undefined)
      const { data: no, error } = await supabase.rpc('asst_take', { p_channel: channel, p_tool: plan.tool })
      if (error) throw new Error('دستیار هنوز روی سرور آماده نشده است؛ چند دقیقهٔ دیگر دوباره بپرسید.')
      if (no) { put({ error: REFUSED[no as string] ?? 'پرسش پذیرفته نشد.' }); return }
      // an open form with the person's words in it needs no second press
      const form = plan.tool === 'draft' && plan.draft && plan.draft.kind !== 'action' && plan.projects.length === 1 && !plan.choices
      if ((plan.tool === 'command' && !plan.choices?.length) || form) {
        const { act } = await import('./act'), command = plan.command ?? { steps: [{ do: 'form' as const, draft: plan.draft as NonNullable<Plan['draft']>, project: plan.projects[0] }] }
        // the page changes under the person: who answers comes along, and a panel over the whole page steps aside
        const moved = () => { const m = useModuleStore.getState(); set({ moved: id }); if (!get().open && window.matchMedia('(min-width: 1000px)').matches && (m.activeModule || m.radarOpen)) useRadin.getState().tell(id) }
        const reply = await act(command, plan.projects[0] ?? null, names, moved)
        put({ plan, reply })
        // a form that was opened must be seen: nothing of the assistant stays over it
        if (reply.form && useSound.getState().mode !== 'car') { moved(); set({ open: false }) }
        void supabase.from('asst_talks').insert({ q, lead: (get().turns.find((t) => t.id === id)?.reply?.lead ?? '').slice(0, 1000) }).then(() => undefined, () => undefined)
        return
      }
      const reply = answer(plan, await gather(plan, names, me.domains, how.fresh))
      const rest = how.who === 'radin' && looks() ? LOOKS_MS - (Date.now() - began) : 0; if (rest > 0) await new Promise((r) => window.setTimeout(r, rest))
      put({ reply, plan })
      if (!how.plan) void supabase.from('asst_talks').insert({ q, lead: reply.lead.slice(0, 1000) }).then(() => undefined, () => undefined)
    } catch (e) { put({ error: e instanceof Error && /[\u0600-\u06ff]/.test(e.message) ? e.message : 'پاسخ آماده نشد؛ اتصال را ببینید و دوباره بپرسید.' }) } finally { set({ busy: false }) }
  },
  clear: () => set({ turns: [] }),
  reset: () => { asked = null; names = []; set({ me: undefined, open: false, busy: false, turns: [] }) },
}))
