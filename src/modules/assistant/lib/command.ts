/**
 * A sentence that asks for something to be DONE in the app, as steps: go to a project, open a module or a tab, filter and search its rows, open a
 * form filled with what was said. What is only a question stays a question (null). Nothing is done here, nothing is guessed: a name that fits several
 * projects or pages is offered. Signing, approving, paying, sending and deleting are never steps; they come back as «refuse». Pure.
 */
import { DRAFT, draftIn, type Draft } from './asks'
import { PLACES, placeIn, plain, rowsIn, type Hit } from './places'
import { matchProjects, ownWords, projectOfDraft, type Named } from './plan'
import type { ModuleKey } from '../../../store/useModuleStore'

export type Step =
  /** project: '' = none was named, '?' = it must be chosen */
  | { do: 'open'; module: ModuleKey; tab?: string; fa: string; tabFa?: string; project: string }
  | { do: 'project'; project: string }
  | { do: 'home' | 'radar' | 'back' | 'inbox' | 'clear' }
  | { do: 'filter' | 'search'; words: string }
  | { do: 'form'; draft: Draft; project: string }
  | { do: 'refuse' | 'lost'; words: string }
/** where the person stands */
export interface At { module: string | null; project: string | null }
export interface Command { steps: Step[]; choices?: string[]; /** other pages of the same name, as commands to choose from */ ways?: string[] }

const GO = /(^| )(برو|بریم|ببر|ببرم|ببرمون|بپر)( |$)|(^| )باز(ش| ش)?( رو| را)? (کن|کنید|بکن|کنی|بشه|شود)( |$)|(^| )وارد( \S+){1,6} (شو|بشو|شوید)( |$)/
const SHOW = /(^| )(نشان|نشون)(م| م)? (بده|بدهید|بدید)( |$)/
const ONLY = /(^| )(فیلتر(ش| ش)?( \S+)? (کن|کنید|بکن|بزن)|(فقط|تنها) )/
const CLEAR = /فیلتر\S*( ها)?( را| رو)?( \S+)? (پاک|حذف|بردار|خالی|برداشته)|(پاک|حذف|خالی) ?(کردن|کن) ?(همه )?فیلتر|(همه|کل)( ?ی? ?(ردیف|موارد)\S*)? (را|رو) (نشان|نشون) بده|بدون فیلتر/
const SEARCH = /(?:دنبال (.+?) (?:بگرد|بگردید)|(.+?)(?: را| رو)? (?:جست ?و? ?جو|سرچ|پیدا) (?:کن|کنید|بکن)|(?:جست ?و? ?جو|سرچ) (?:کن|کنید) (.+))$/
const HERE = /(^| )(در|توی?|داخل|از) (همین |این )?(صفحه|فهرست|لیست|جدول)|(^| )(اینجا|همینجا|همین جا)( |$)/
const DENY = /(امضا|تایید|تصویب|رد|حذف|پاک|ارسال|ابلاغ|پرداخت|ویرایش|لغو|قطعی|ذخیره)( ش| اش|ش)? (کن|کنید|بکن|بزن|بده)( |$)|بفرست(ش)?( |$)|امضا(ش)? بزن/
/** a question, whatever verb it has */
const ASKS = /(^| )(چرا|چطور|چگونه|چقدر|چه ?قدر|چند|کدام|کدوم|ایا|چیه|چیست|چیا|کجاست|کیست|کیه|ببین|بگو|بپرس|مقایسه|خلاصه|یک برگی|وضعیت چ\S*)( |$)/
const FILL = new Set('لطفا خب خوب حالا اول بعد بعدش سپس ابتدا و هم را رو به در توی تو داخل از با برای که این ان اون همین همان انجا اونجا ماژول بخش صفحه زبانه تب قسمت سربرگ منوی منو پروژه پروژه ی یک یه ی ها های من برام برایم برایمان ما آوید اوید رادین دستیار جان برو بریم ببر ببرم بپر باز بازش کن کنید بکن کنی بشه شود وارد شو بشو شوید نشان نشون نشانم نشونم بده بدهید بدید فیلتر فیلترش بزن فقط تنها ردیف ردیفها موارد مواردی همه کل سامانه مدیریت هایی هستند هست است دارد دارند داره دارن باشد باشند باشه مربوط مال فهرست لیست جدول اینجا همینجا جا تا اش ش'.split(' '))
const bare = (s: string) => s.split(' ').filter((w) => w && !FILL.has(w)).join(' ')

/** the sentence in the pieces that each ask for one thing, in the words that were said */
export function pieces(q: string): string[] {
  const t = q.replace(/[\u200c\n\t]/g, ' ') // same length as q, so each place found in it is the place in q
  const at = new Set<number>()
  const mark = (r: RegExp, end: boolean) => { for (const m of t.matchAll(r)) at.add(m.index + (end ? m[0].length : 0)) }
  mark(/[،,؛;.!؟?]+\s*/g, true)
  mark(/(?<=\s)(?:و\s+)?(?:بعدش|سپس|آخرش|در آخر)(?=\s)/g, false)
  mark(/(?<=\s)(?<!(?:هفته|ماه|روز|جلسه|جلسهٔ|سال|مرحله|دفعه) )(?:و\s+)?بعد(?=\s+(?!از\s|ی\s))/g, false)
  mark(/(?:باز(?: ?ش)? (?:کن|کنید|بکن|کنی)|(?:نشان|نشون)(?: ?م)? (?:بده|بدهید|بدید)|فیلتر(?: ?ش)? (?:کن|کنید|بکن|بزن)|(?:سرچ|پیدا|جست ?و? ?جو) (?:کن|کنید|بکن))(?=\s|$)/g, true)
  mark(/(?<=\s)(?:و\s+)?برو(?=\s)/g, false)
  const cuts = [0, ...[...at].sort((a, b) => a - b), q.length]
  return cuts.slice(0, -1).map((a, i) => q.slice(a, cuts[i + 1]).trim()).filter((x) => plain(x))
}

/** «پروژهٔ آبادان» when no project has that name: it must be chosen, never left out in silence */
function strange(n: string): RegExpExecArray | null { const m = /(?:^| )پروژه(?: ی)? (\S+)(?= |$)/.exec(n); return m && !FILL.has(m[1]) && !/^(ها|های|هایی|ای)$/.test(m[1]) ? m : null }
/** the project a piece names, and the piece without its name */
function projectIn(n: string, full: Named[]): { ids: string[]; rest: string } {
  // what stands in brackets describes a project, it does not name it
  const names = full.map((p) => ({ ...p, name: p.name.replace(/\([^)]*\)/g, ' ') }))
  const ids = matchProjects(n, names); if (!ids.length) return { ids, rest: n }
  const own = new Set(ids.flatMap((id) => ownWords(names.find((p) => p.id === id) as Named)))
  // «ایستگاه» and «خط» go only with the name they stand before: elsewhere they belong to a page's own name
  const left = n.split(' ').map((w) => (own.has(w) || own.has(w.replace(/(های|ها|ی)$/, '')) ? '#' : w)).join(' ').replace(/(^| )(\d+ )?(اینچی?|کیلومتری?)(?= |$)/g, ' #').replace(/\s+/g, ' ')
  return { ids, rest: left.replace(/(?:(?<=^| )(?:خط لوله|خط|ایستگاه|طرح)(?: (?:انتقال|تقویت|فشار|گاز))* )?#/g, ' ').replace(/\s+/g, ' ').trim() }
}

export function commandIn(q: string, names: Named[], at: At, today: string): Command | null {
  if (ASKS.test(GO.test(plain(q)) ? plain(q).replace(/(^| )(مقایسه|خلاصه)(?= |$)/g, ' ') : plain(q)) && !DRAFT.test(plain(q))) return null
  const steps: Step[] = [], out: Command = { steps }, parts = pieces(q)
  let on: string | null = at.module, project = '', acted = false, filed = 0
  const choose = (ids: string[]) => { out.choices ??= ids.length ? ids : names.map((p) => p.id); return '?' }
  const opened = () => [...steps].reverse().find((s) => s.do === 'open') as Extract<Step, { do: 'open' }> | undefined
  const open = (h: Hit, ids: string[]) => {
    const id = ids.length === 1 ? ids[0] : ids.length ? choose(ids) : project || (h.place.one && !at.project ? choose(names.map((p) => p.id)) : '')
    const last = steps[steps.length - 1]; if (last?.do === 'project' && (!ids.length || last.project === id)) steps.pop()
    steps.push({ do: 'open', module: h.place.module, fa: h.place.fa, project: id, ...(h.tab ? { tab: h.tab[0], tabFa: h.tab[1] } : {}) })
    project = id; on = h.place.module; acted = true
  }
  /** the rows of the page one is on, or is sent to */
  const rows = (kind: 'filter' | 'search', words: string) => {
    const o = opened(); if (o && !o.tab) { const p = PLACES.find((x) => x.module === o.module), t = p?.list && p.tabs.find((x) => x[0] === p.list); if (t) { o.tab = t[0]; o.tabFa = t[1] } }
    steps.push({ do: kind, words }); acted = true
  }
  for (let i = 0; i < parts.length; i++) {
    const c = parts[i], n = plain(c); if (!bare(n) && !GO.test(n) && !SHOW.test(n)) continue
    if (CLEAR.test(n)) { steps.push({ do: 'clear' }); acted = true; continue }
    if (DRAFT.test(n)) {
      // what follows belongs to the same form, until something else is asked for
      let all = c; while (parts[i + 1] && !GO.test(plain(parts[i + 1])) && !SHOW.test(plain(parts[i + 1])) && !DENY.test(plain(parts[i + 1])) && !DRAFT.test(plain(parts[i + 1]))) all += ` ${parts[++i]}`
      const ids = projectOfDraft(c, names.map((p) => ({ ...p, name: p.name.replace(/\([^)]*\)/g, ' ') })))
      steps.push({ do: 'form', draft: draftIn(all, today), project: ids.length === 1 ? ids[0] : ids.length ? choose(ids) : project || at.project || choose(names.map((p) => p.id)) })
      filed++; continue
    }
    if (DENY.test(n)) { steps.push({ do: 'refuse', words: c.replace(/^(?:(?:و|هم|بعدش|بعد|سپس)\s+)+/, '').replace(/[،,.]+\s*$/, '') }); continue }
    const go = GO.test(n), show = SHOW.test(n), only = ONLY.test(n), chained = acted || steps.length > 0
    if (go && /(^| )(صفحه|میز) ?(ی )?(اول|اصلی|خانه|نخست)( |$)|(^| )(خانه|لانچ ?پد|هاب)( |$)/.test(n)) { steps.push({ do: 'home' }); on = null; project = ''; acted = true; continue }
    if (/(^| )(برگرد|بازگرد|برگردیم|برو عقب|به عقب|صفحه قبل\S*)( |$)/.test(n) && !bare(n.replace(/برگرد(یم)?|بازگرد|عقب|صفحه|قبل\S*/g, ''))) { steps.push({ do: 'back' }); acted = true; continue }
    if (go && /کارتابل( |$)/.test(n) && !placeIn(n, on)[0]?.tab) { steps.push({ do: 'inbox' }); acted = true; continue }
    // looking for words in the rows of this page; without a page it stays a search of the records
    const s = SEARCH.exec(n), sought = s && bare((s[1] ?? s[2] ?? s[3] ?? '').replace(HERE, ' '))
    if (s && !go && (HERE.test(n) || (chained && acted))) {
      const r = rowsIn(sought ?? ''), w = r ? bare((sought ?? '').replace(r.m, ' ').replace(/\s+/g, ' ')) : sought ?? ''
      if (w) { rows('search', w); continue }
    }
    if (s && !go) { if (!chained) return null; steps.push({ do: 'lost', words: c }); continue }

    // the page is read first, then the project in what is left: a module's name is no project's name
    let named = projectIn(n, names), hits = placeIn(named.ids.length ? named.rest : n, on)
    const odd = !named.ids.length && !hits.some((x) => x.said.some((w) => w.includes('پروژه'))) ? strange(n) : null
    if (odd && (hits.length || acted)) { named = { ids: names.map((p) => p.id), rest: n.replace(odd[0], ' ').replace(/\s+/g, ' ').trim() }; hits = placeIn(named.rest, on) }
    const h = hits[0]
    const filters = show || only, r = rowsIn(named.rest)
    if (filters && !go) {
      const left = bare((r ? named.rest.replace(r.m, ' ') : named.rest).replace(/\s+/g, ' ')), stands = !!on && (!r || r.place.module === on || (r.place.module === 'taskissue' && on === 'issues'))
      if (left && (only || acted || stands || /بدون|بی /.test(left)) && (r || on)) { if (r && !stands && opened()?.module !== r.place.module) open({ place: r.place, said: [r.m], rest: left }, named.ids); rows('filter', left); continue }
      if (!chained || !h || h.rest.split(' ').filter((w) => !FILL.has(w)).length) { if (!chained) return null; if (left) steps.push({ do: 'lost', words: c }); continue }
    }
    if (!go && !show && !chained && !(h || named.ids.length)) return null
    if (h) {
      const left = bare(h.rest)
      if (!go && !chained && parts.length === 1) return null
      if (left && /\d/.test(left) && !chained && at.module !== h.place.module) return null
      if (hits.length > 1) out.ways ??= hits.map((x) => `${x.tab?.[1]} در ${x.place.fa} را باز کن`)
      open(h, named.ids); if (!go && !show && !acted) acted = false
      // «ریسک‌های بحرانی را باز کن»: what is left of the words chooses among the rows
      if (left) { if (h.place.list || on === h.place.module) rows(/\d/.test(left) ? 'search' : 'filter', left); else steps.push({ do: 'lost', words: left }) }
      continue
    }
    const left = bare(named.rest)
    if (named.ids.length && !left) { project = named.ids.length === 1 ? named.ids[0] : choose(named.ids); steps.push({ do: 'project', project }); if (go) acted = true; continue }
    if (!chained && parts.length === 1) return go && /پروژه/.test(n) && left && !named.ids.length ? { steps: [{ do: 'project', project: '?' }], choices: names.map((p) => p.id) } : null
    if (go && /پروژه/.test(n) && left) { project = choose([]); steps.push({ do: 'project', project }); acted = true; continue }
    if (acted && left && on && !go) { rows('filter', left); continue }
    if (left || go) steps.push({ do: 'lost', words: c })
  }
  // a lone form is the draft of before; words without one thing that can be done are a question
  if (!acted || (filed === steps.length)) return null
  if (steps.every((s) => s.do === 'lost' || s.do === 'refuse')) return null
  return out
}
