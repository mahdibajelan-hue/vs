import { useEffect, useMemo, useState } from 'react'
import { ArrowDownLeft, ArrowRight, ArrowUpRight, CheckCheck, Clock, Files, FolderOpen, Hourglass, Inbox, List, Mail, PenLine, Search } from 'lucide-react'
import { useMasterDataStore } from '../../masterdata/store/useMasterDataStore'
import { useAuthStore } from '../../../store/useAuthStore'
import { useRemembered } from '../../../lib/navMemory'
import { todayTehran } from '../../../lib/today'
import { ALL, useCorStore, type Opened } from '../store/useCorStore'
import { GENERAL, GENERAL_FA, answered, dayHead, foldersOf, inFolder, isShown, search, stampOf, unreadOf, waitsReply, type Folder, type Marks } from '../lib/model'
import type { CorLetter, LetterDraft, LetterText } from '../types'
import { LetterEditor } from '../components/LetterEditor'
import { IncomingForm } from '../components/IncomingForm'
import { LetterView } from '../components/LetterView'
import { LetterRow } from '../components/LetterRow'
import { Folders } from '../components/Folders'
import { FolderGrid } from '../components/FolderGrid'
import { DocRows, ShelfDocs } from '../components/Docs'
import { focusRow } from '../../../lib/openRecord'
import { shelfName, shelfOf, shelfTint, shelvesOf, type Shelf } from '../lib/shelves'
import { BackCtx, forgetPlace, lastPlace, useDocSearch, useProjectDocs } from '../lib/projectDocs'

const BOXES = [['all', 'همه', Inbox], ['unread', 'خوانده‌نشده', Mail], ['mine', 'منتظر من', Hourglass], ['in', 'دریافتی', ArrowDownLeft], ['out', 'ارسالی', ArrowUpRight], ['transmittal', 'ترانسمیتال', Files], ['waiting', 'منتظر پاسخ', Clock], ['draft', 'پیش‌نویس و امضا', PenLine]] as const
const EMPTY: Partial<Record<Folder, string>> = { mine: 'نامه‌ای منتظر شما نیست.', unread: 'همهٔ نامه‌ها را خوانده‌اید.', transmittal: 'ترانسمیتالی ثبت نشده است.', waiting: 'نامه‌ای منتظر پاسخ نیست.' }
type Form = null | { kind: 'out' | 'in'; projectId: string; letter: CorLetter | null; text: LetterText | null; start?: Partial<LetterDraft>; answers?: CorLetter }
const STEP = 60, fa = (n: number) => n.toLocaleString('fa-IR')
/** The letters: from the home page first the folders of the projects; inside a folder, or inside a project, its boxes and their letters. */
export function LettersPage({ projectId, inProject, onProject, openId, setOpenId }: { projectId: string; /** opened from inside a project: there is no way out to the folders */ inProject: boolean; onProject: (id: string | null) => void; openId: string | null; setOpenId: (id: string | null) => void }) {
  const cs = useCorStore(), projects = useMasterDataStore((s) => s.projects), me = useAuthStore((s) => s.profile?.id)
  // back from a document that was opened here
  const [last] = useState(() => lastPlace(projectId))
  useEffect(() => { if (last) { forgetPlace(); focusRow(last.id) } }, [last])
  const [folder, setFolder] = useState<Folder>('all'), [q, setQ] = useState(last?.q ?? ''), [form, setForm] = useState<Form>(null), [shown, setShown] = useState(STEP)
  const [flat, setFlat] = useRemembered<boolean>('corFlat', false, (v) => typeof v === 'boolean')
  // a project's folder: its subfolders, and one of them opened on its letters or on the documents
  const [shelf, setShelf] = useState<Shelf | null>((last?.shelf as Shelf | null) ?? null), [pane, setPane] = useState<'letters' | 'docs'>(last?.pane ?? 'letters')
  const inside = projectId === ALL ? null : projectId, issued = useProjectDocs(inside), found = useDocSearch(inside, q)
  const letters = useMemo(() => cs.letters.filter(isShown), [cs.letters])
  const x: Marks = useMemo(() => ({ mine: new Set(cs.work.filter((w) => !w.kind.startsWith('accord')).map((w) => w.letterId)), unread: unreadOf(letters, cs.reads, me), done: answered(letters) }), [cs.work, cs.reads, letters, me])
  const shelves = useMemo(() => (inside ? shelvesOf(letters, issued.docs, issued.days, x) : []), [inside, letters, issued, x]), sum = shelves.find((s) => s.id === shelf)
  // a search looks into every subfolder
  const here = useMemo(() => (shelf && !q.trim() ? letters.filter((l) => shelfOf(l) === shelf) : letters), [letters, shelf, q])
  const openShelf = (id: Shelf | null) => { const s = shelves.find((k) => k.id === id); setShelf(id); setFolder('all'); setPane(s && !s.letters ? 'docs' : 'letters') }
  const list = useMemo(() => search(here.filter((l) => inFolder(l, folder, x)), q).sort((a, b) => stampOf(b).localeCompare(stampOf(a))), [here, folder, x, q])
  const nameOf = (id: string) => id === GENERAL ? GENERAL_FA : projects.find((p) => p.id === id)?.officialName ?? ''
  const home = projectId === ALL && !flat && !q.trim()
  const folders = useMemo(() => home ? foldersOf(letters, [...(cs.can(GENERAL, 'view') ? [GENERAL] : []), ...projects.filter((p) => cs.can(p.id, 'view')).map((p) => p.id)], x) : [], [home, letters, projects, x, cs])
  const cur = cs.letters.find((l) => l.id === openId) ?? null, today = todayTehran(), write = projectId !== ALL && cs.can(projectId, 'write')
  useEffect(() => setShown(STEP), [folder, q])
  useEffect(() => { document.getElementById('im-main')?.scrollTo(0, 0) }, [shelf])
  useEffect(() => { if (openId && !cur && !form) setOpenId(null) }, [openId, cur, form, setOpenId])
  const edit = (l: CorLetter, o: Opened) => { setOpenId(null); setForm({ kind: l.dir, projectId: l.projectId, letter: l, text: o.text }) }
  const reply = (l: CorLetter) => { setOpenId(null); setForm({ kind: 'out', projectId: l.projectId, letter: null, text: null, start: { replyTo: l.id, toHonor: l.fromName ? 'جناب آقای' : 'شرکت محترم', toName: l.fromName, toTitle: l.fromTitle, toOrg: l.fromOrg, subject: l.subject, secret: l.secret } }) }
  const close = (id?: string) => { setForm(null); if (id) setOpenId(id) }
  const signers = projectId === ALL || cs.people.some((p) => p.canSign && (p.projectId === null || p.projectId === projectId))
  const row = (l: CorLetter) => <LetterRow key={l.id} l={l} unread={x.unread.has(l.id)} mine={x.mine.has(l.id)} late={waitsReply(l, x.done) && l.replyBy! < today} project={projectId === ALL ? nameOf(l.projectId) : undefined} onOpen={setOpenId} />
  // under the head of its day; the letters come newest first, so a head changes only downwards
  const groups = useMemo(() => { const out: { head: string; items: CorLetter[] }[] = []; for (const l of list.slice(0, shown)) { const head = dayHead(todayTehran(new Date(stampOf(l))), today); if (out.at(-1)?.head !== head) out.push({ head, items: [] }); out.at(-1)!.items.push(l) } return out }, [list, shown, today])
  const back = useMemo(() => ({ last, keep: (d: { id: string; kind: string; on: string | null }) => ({ p: projectId, shelf, pane, q, id: d.id, kind: d.kind, on: d.on }) }), [last, projectId, shelf, pane, q])
  const waiting = home ? letters.filter((l) => x.mine.has(l.id)).slice(0, 5) : []
  return (
    <BackCtx.Provider value={back}><div style={{ display: 'grid', gap: 16 }}>
      <div className="cor-bar">
        {shelf ? <button type="button" className="im-btn cor-back" onClick={() => { setQ(''); openShelf(null) }}><ArrowRight size={14} /> زیرپوشه‌ها</button>
          : projectId !== ALL && !inProject && <button type="button" className="im-btn cor-back" onClick={() => { setFolder('all'); setQ(''); onProject(null) }}><ArrowRight size={14} /> پوشه‌ها</button>}
        <label className="cor-search"><Search size={15} aria-hidden /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="شماره، موضوع، گیرنده یا فرستنده" aria-label="جست‌وجوی نامه" /></label>
        {projectId === ALL && <div className="im-seg" role="group" aria-label="نمای نامه‌ها"><button aria-pressed={!flat} className={flat ? '' : 'on'} onClick={() => setFlat(false)}><FolderOpen size={14} aria-hidden /> پوشه‌ها</button><button aria-pressed={flat} className={flat ? 'on' : ''} onClick={() => setFlat(true)}><List size={14} aria-hidden /> همهٔ نامه‌ها</button></div>}
        {write && <span className="cor-row"><button className="im-btn" onClick={() => setForm({ kind: 'in', projectId, letter: null, text: null })}><ArrowDownLeft size={14} /> ثبت وارده</button><button className="im-btn im-btn-primary" onClick={() => setForm({ kind: 'out', projectId, letter: null, text: null })}><PenLine size={14} /> نامهٔ جدید</button></span>}
      </div>
      {!signers && cs.can(projectId, 'write') && <p className="cor-note is-warn">{projectId === GENERAL ? 'برای نامه‌های دفتر' : 'برای این پروژه'} هنوز امضاکنندهٔ مجاز تعیین نشده است و نامه‌ای صادر نمی‌شود. مدیر سامانه در «تنظیمات ← افراد مجاز» امضاکننده را مشخص کند.</p>}
      {home ? <>
        {waiting.length > 0 && <section className="cor-wait"><h2>منتظر اقدام شما <em>{fa(x.mine.size)}</em></h2><ul className="cor-list im-card">{waiting.map(row)}</ul></section>}
        {folders.length ? <section><h2 className="cor-h">پوشهٔ پروژه‌ها{x.unread.size > 0 && <small>{fa(x.unread.size)} نامهٔ خوانده‌نشده</small>}</h2><Folders list={folders} nameOf={nameOf} onOpen={(id) => { setFolder('all'); onProject(id) }} /></section>
          : <div className="im-card im-empty"><Inbox size={26} aria-hidden /><p>هنوز پوشه‌ای برای شما نیست. نامه‌ای که به شما ارجاع شود همین‌جا دیده می‌شود.</p></div>}
      </> : <>
      {inside && !q.trim() && (!inProject || shelf) && <h2 className="cor-h cor-path">{!inProject && <span>{nameOf(projectId)}</span>}{shelf && <b>{shelfName(shelf)}</b>}</h2>}
      {inside && !shelf && !q.trim() && (!issued.ready ? <div className="im-skeleton" style={{ height: 132, borderRadius: 14 }} /> : shelves.length > 0 && <FolderGrid small onOpen={(id) => openShelf(id as Shelf)} list={shelves.map((s) => ({ id: s.id, tint: shelfTint(s.id), name: shelfName(s.id), meta: [s.letters && `${fa(s.letters)} نامه`, s.docs && `${fa(s.docs)} سند`].filter(Boolean).join(' · '), unread: s.unread, mine: s.mine }))} />)}
      {sum && !q.trim() && sum.letters > 0 && sum.docs > 0 && <div className="im-seg" style={{ justifySelf: 'start' }} role="tablist" aria-label="محتوای زیرپوشه">{([['letters', 'نامه‌ها', sum.letters], ['docs', 'اسناد صادرشده', sum.docs]] as const).map(([k, label, n]) => <button key={k} role="tab" aria-selected={pane === k} className={pane === k ? 'on' : ''} onClick={() => setPane(k)}>{label} <em>{fa(n)}</em></button>)}</div>}
      {shelf && pane === 'docs' && !q.trim() ? <div className="cor-in" key={shelf}><ShelfDocs shelf={shelf} projectId={projectId} docs={issued.docs} days={issued.days} /></div> : <div className="cor-desk cor-in" key={shelf ?? ''}>
        <nav className="cor-boxes" role="tablist" aria-label="صندوق‌های نامه">{BOXES.filter(([f]) => f !== 'unread' || cs.reads).map(([f, label, Icon]) => { const n = here.filter((l) => inFolder(l, f, x)).length; return (
          <button key={f} role="tab" aria-selected={folder === f} className={`${folder === f ? 'on' : ''}${n && (f === 'mine' || f === 'unread') ? ` is-${f}` : ''}`} onClick={() => setFolder(f)}><Icon size={15} aria-hidden /><span>{label}</span>{n > 0 && <em>{fa(n)}</em>}</button>) })}</nav>
        <div className="cor-pile">
          {inside && !shelf && !q.trim() && shelves.length > 0 && <h2 className="cor-h">همهٔ نامه‌های پروژه</h2>}
          {list.length === 0 ? <div className="im-card im-empty"><Inbox size={26} aria-hidden /><p>{q ? found.length ? 'نامه‌ای با این مشخصات نیست؛ اسناد پیداشده در پایین آمده‌اند.' : 'نامه‌ای با این مشخصات پیدا نشد.' : EMPTY[folder] ?? 'هنوز نامه‌ای اینجا نیست.'}</p></div>
            : groups.map((g, i) => <section key={g.head}><h3 className="cor-day">{g.head}{i === 0 && list.some((l) => x.unread.has(l.id)) && <button type="button" onClick={() => void cs.markRead(list.filter((l) => x.unread.has(l.id)).map((l) => l.id), true)}><CheckCheck size={13} aria-hidden /> همه خوانده شد</button>}</h3><ul className="cor-list im-card">{g.items.map(row)}</ul></section>)}
          {list.length > shown && <button className="im-btn" style={{ justifySelf: 'center' }} onClick={() => setShown((n) => n + STEP)}>نمایش بیشتر ({fa(list.length - shown)} نامهٔ دیگر)</button>}
          {found.length > 0 && <section><h3 className="cor-day"><span>اسناد صادرشده <small>{fa(found.length)}</small></span></h3><DocRows key={q} list={found} projectId={projectId} named /></section>}
        </div>
      </div>}
      </>}
      {cur && !form && <LetterView letter={cur} unread={x.unread.has(cur.id)} onClose={() => setOpenId(null)} onEdit={edit} onReply={reply} onAnswer={(l) => { setOpenId(null); setForm({ kind: 'in', projectId: l.projectId, letter: null, text: null, answers: l }) }} onOpen={setOpenId} />}
      {form?.kind === 'out' && <LetterEditor projectId={form.projectId} project={nameOf(form.projectId)} letter={form.letter} text={form.text} start={form.start} onClose={close} />}
      {form?.kind === 'in' && <IncomingForm projectId={form.projectId} letter={form.letter} text={form.text} replyTo={form.answers} onClose={close} />}
    </div></BackCtx.Provider>
  )
}
