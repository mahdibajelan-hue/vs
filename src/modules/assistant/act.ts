/**
 * Does the steps of a command one after the other and says what was done. It goes only where the person's own access lets them go, leaves no half-filled
 * form behind, and stops where a step cannot be done. Nothing is saved here: a form is only opened and filled, the person registers it.
 */
import { deepLink } from '../../lib/openRecord'
import { leaveMessage, openPlace, parseLoc } from '../../lib/urlState'
import { useAuthStore } from '../../store/useAuthStore'
import { hasModuleAccess, useModuleAccessStore } from '../../store/useModuleAccessStore'
import { PROJECT_SCOPED_MODULES, useModuleStore } from '../../store/useModuleStore'
import { useProjectContextStore } from '../../store/useProjectContextStore'
import { useInboxStore } from '../inbox/store/useInboxStore'
import { clearPage, filterPage, searchPage, standing } from './hand'
import type { Reply } from './lib/answer'
import type { Command, Step } from './lib/command'
import { formatJalaliFa } from '../../lib/jalali'
import type { Named } from './lib/plan'

const frame = () => new Promise((r) => window.setTimeout(r, 60))
const LEVEL = { critical: 'بحرانی', high: 'زیاد', medium: 'متوسط', low: 'کم' }

export async function act(command: Command, chosen: string | null, names: Named[], /** the page was left for another */ moved: () => void): Promise<Reply> {
  const said: string[] = [], out: Reply = { tool: 'command', understood: '', lead: '', lines: [], notes: [], choices: [], next: [], say: '', context: { projects: [], tool: 'command' } }
  const nameOf = (id: string) => `«${(names.find((n) => n.id === id)?.name ?? 'پروژه').replace(/\s*\([^)]*\)\s*$/, '')}»`, may = (m: Parameters<typeof hasModuleAccess>[1]) => hasModuleAccess(useModuleAccessStore.getState().accessibleModules, m) && (m !== 'admin' || !!useAuthStore.getState().profile?.isAdmin)
  /** a page that not every project has: the module itself goes elsewhere then, and that is said */
  let asked: { module: string; tab: string; fa: string; place: string; said: number } | null = null
  const pid = (p: string) => (p === '?' ? chosen ?? '' : p)
  let before = new Set<Element>()
  /** false: the work stops here */
  const run = async (s: Step): Promise<boolean> => {
    const leaves = s.do === 'open' || s.do === 'project' || s.do === 'home' || s.do === 'radar' || s.do === 'back' || (s.do === 'form' && s.draft.kind !== 'action')
    if (leaves && leaveMessage()) { said.push('فرم نیمه‌کاره‌ای در این صفحه باز است. اول آن را ذخیره کنید یا ببندید، بعد دوباره بگویید.'); return false }
    if (s.do === 'open') {
      if (!may(s.module)) { said.push(`«${s.fa}» برای شما باز نیست.`); return false }
      const st = useModuleStore.getState(), ctx = useProjectContextStore.getState(), p = pid(s.project), scoped = PROJECT_SCOPED_MODULES.has(s.module), at = p || (scoped ? ctx.projectId ?? '' : ''), [tab = '', sub = ''] = (s.tab ?? '').split(':')
      before = standing(); if (p && ctx.projectId !== p) ctx.setProject(p)
      st.enterModule(s.module, scoped && at ? 'project' : undefined, s.tab)
      if (tab || at) openPlace({ module: s.module, radar: false, tab, sub, p: at, r: '', w: scoped && at ? 'project' : '' })
      if (at) out.context.projects = [at]
      said.push(`${s.tabFa ? `«${s.tabFa}» در ${s.fa}` : `«${s.fa}»`}${p ? ` برای ${nameOf(p)}` : ''} باز شد.`); asked = tab ? { module: s.module, tab, fa: s.tabFa ?? '', place: s.fa, said: said.length - 1 } : null; moved(); await frame(); return true
    }
    if (s.do === 'project') {
      const p = pid(s.project); if (!p) { said.push('نام این پروژه را نشناختم؛ نام آن را همان‌طور که در سامانه است بگویید.'); return false }
      before = standing(); useProjectContextStore.getState().setProject(p); useModuleStore.getState().backToRadar(); out.context.projects = [p]; said.push(`پروژهٔ ${nameOf(p)} باز شد.`); moved(); await frame(); return true
    }
    if (s.do === 'home') { before = standing(); useModuleStore.getState().exitToHub(); said.push('صفحهٔ اول باز شد.'); moved(); await frame(); return true }
    if (s.do === 'radar') { before = standing(); useModuleStore.getState().backToRadar(); said.push('صفحهٔ پروژه‌ها باز شد.'); moved(); await frame(); return true }
    if (s.do === 'back') { before = standing(); history.back(); said.push('به صفحهٔ پیش برگشتم.'); moved(); await frame(); return true }
    if (s.do === 'inbox') { useInboxStore.getState().setOpen(true); said.push('کارتابل باز شد.'); return true }
    if (s.do === 'clear') { said.push(await clearPage(before) ? 'فیلترها برداشته شد.' : 'فیلتر فعالی در این صفحه نبود.'); return true }
    if (s.do === 'search') { said.push(await searchPage(s.words, before) ? `«${s.words}» در این صفحه جست‌وجو شد.` : 'در این صفحه کادر جست‌وجو پیدا نکردم.'); return true }
    if (s.do === 'filter') {
      const f = await filterPage(s.words, before)
      if (!f) { said.push('در این صفحه فیلتری پیدا نکردم.'); return true }
      if (f.set.length) said.push(`فیلتر زده شد: ${f.set.join('، ')}.`)
      if (f.many.length) said.push(`چند نفر با نام «${f.many.join('، ')}» هست؛ نام کامل را بگویید.`)
      if (f.left.length) said.push(`برای «${f.left.join(' ')}» فیلتری در این صفحه نیست.`)
      return true
    }
    if (s.do === 'form') {
      const p = pid(s.project), d = s.draft; if (!p) { said.push('نگفتید برای کدام پروژه ثبت شود.'); return false }
      out.context.projects = [p]
      if (d.kind === 'action') { if (!d.title) { said.push('متن اقدام را هم بگویید.'); return true } out.offer = { kind: 'draft', draft: d, projectId: p }; said.push(`اقدام «${d.title}» برای ${nameOf(p)} آماده است؛ با «ثبت شود» ثبت می‌شود.`); return true }
      const module = d.kind === 'risk' ? 'risk' as const : 'issues' as const; if (!may(d.kind === 'risk' ? 'risk' : 'taskissue')) { said.push(`ثبت ${d.kind === 'risk' ? 'ریسک' : 'مسئله'} برای شما باز نیست.`); return false }
      const st = useModuleStore.getState(), there = st.activeModule === module || (module === 'issues' && st.activeModule === 'taskissue'), link = { module, recordId: '', draft: { title: d.title.slice(0, 120), description: d.title, owner: d.owner, due: d.due, level: d.level }, masterProjectId: p }
      if (there && useProjectContextStore.getState().projectId === p) { const { useDeepLinkStore } = await import('../../store/useDeepLinkStore'); useDeepLinkStore.getState().request(link) } else { before = standing(); useProjectContextStore.getState().setProject(p); deepLink(link); moved() }
      out.form = true
      const has = [d.title && 'عنوان', d.owner && `مسئول (${d.owner})`, d.due && `مهلت ${formatJalaliFa(d.due)}`, d.level && `شدت ${LEVEL[d.level]}`].filter(Boolean)
      said.push(`فرم ثبت ${d.kind === 'risk' ? 'ریسک' : 'مسئله'} برای ${nameOf(p)} باز شد${has.length ? ` با ${has.join('، ')}` : ''}. آن را ببینید، کامل کنید و خودتان ثبت کنید.`); return true
    }
    if (s.do === 'refuse') { said.push(`«${s.words}» را انجام نمی‌دهم؛ امضا، تأیید، پرداخت، ارسال و حذف را خودتان در همان صفحه انجام دهید.`); return true }
    if ('words' in s) said.push(`«${s.words}» را نفهمیدم؛ ساده‌تر بگویید.`); return true
  }
  for (const s of command.steps) if (!await run(s)) break
  const to = asked as { module: string; tab: string; fa: string; place: string; said: number } | null
  if (to) { await new Promise((r) => window.setTimeout(r, 900)); const x = parseLoc(); if (x.module === to.module && x.tab && x.tab !== to.tab) said[to.said] = `«${to.fa}» در این پروژه نیست یا برای شما باز نیست؛ صفحهٔ دیگری از ${to.place} باز شد.` }
  out.lead = said.join(' '); out.say = said.join(' ').replace(/[«»]/g, ''); if (command.ways) out.next = command.ways.slice(1)
  return out
}
