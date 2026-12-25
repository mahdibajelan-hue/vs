import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, ArrowDownLeft, ArrowUpRight, Inbox, PenLine, Search } from 'lucide-react'
import { Chip, faDigits, fmtD } from '../../finance/components/fn'
import { useMasterDataStore } from '../../masterdata/store/useMasterDataStore'
import { todayTehran } from '../../../lib/today'
import { ALL, useCorStore, type Opened } from '../store/useCorStore'
import { GENERAL, GENERAL_FA, STATUS_FA, answered, inFolder, isShown, party, search, waitsReply, type Folder } from '../lib/model'
import type { CorLetter, LetterDraft, LetterText } from '../types'
import { LetterEditor } from '../components/LetterEditor'
import { IncomingForm } from '../components/IncomingForm'
import { LetterView } from '../components/LetterView'

const FOLDERS: [Folder, string][] = [['all', 'همه'], ['mine', 'منتظر من'], ['out', 'صادره'], ['in', 'وارده'], ['waiting', 'منتظر پاسخ'], ['draft', 'پیش‌نویس و امضا']]
type Form = null | { kind: 'out' | 'in'; projectId: string; letter: CorLetter | null; text: LetterText | null; start?: Partial<LetterDraft>; answers?: CorLetter }
const STEP = 60
export function LettersPage({ projectId, openId, setOpenId }: { projectId: string; openId: string | null; setOpenId: (id: string | null) => void }) {
  const cs = useCorStore(), projects = useMasterDataStore((s) => s.projects)
  const [folder, setFolder] = useState<Folder>('all'), [q, setQ] = useState(''), [form, setForm] = useState<Form>(null), [shown, setShown] = useState(STEP)
  const letters = useMemo(() => cs.letters.filter(isShown), [cs.letters])
  const x = useMemo(() => ({ mine: new Set(cs.work.map((w) => w.letterId)), done: answered(letters) }), [cs.work, letters])
  const list = useMemo(() => search(letters.filter((l) => inFolder(l, folder, x)), q), [letters, folder, x, q])
  const count = (f: Folder) => letters.filter((l) => inFolder(l, f, x)).length
  const nameOf = (id: string) => id === GENERAL ? GENERAL_FA : projects.find((p) => p.id === id)?.officialName ?? ''
  const cur = cs.letters.find((l) => l.id === openId) ?? null, today = todayTehran(), write = projectId !== ALL && cs.can(projectId, 'write')
  useEffect(() => setShown(STEP), [folder, q])
  useEffect(() => { if (openId && !cur && !form) setOpenId(null) }, [openId, cur, form, setOpenId])
  const edit = (l: CorLetter, o: Opened) => { setOpenId(null); setForm({ kind: l.dir, projectId: l.projectId, letter: l, text: o.text }) }
  const reply = (l: CorLetter) => { setOpenId(null); setForm({ kind: 'out', projectId: l.projectId, letter: null, text: null, start: { replyTo: l.id, toHonor: l.fromName ? 'جناب آقای' : 'شرکت محترم', toName: l.fromName, toTitle: l.fromTitle, toOrg: l.fromOrg, subject: l.subject, secret: l.secret } }) }
  const close = (id?: string) => { setForm(null); if (id) setOpenId(id) }
  const signers = projectId === ALL || cs.people.some((p) => p.canSign && (p.projectId === null || p.projectId === projectId))
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <div className="cor-bar">
        <div className="im-seg" role="tablist" aria-label="دسته‌های نامه">{FOLDERS.map(([f, label]) => { const n = f === 'all' ? 0 : count(f); return <button key={f} role="tab" aria-selected={folder === f} className={folder === f ? 'on' : ''} onClick={() => setFolder(f)}>{label}{n > 0 && <em className={f === 'mine' ? 'hot' : ''}>{n.toLocaleString('fa-IR')}</em>}</button> })}</div>
        <label className="cor-search"><Search size={15} aria-hidden /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="شماره، موضوع، گیرنده یا فرستنده" aria-label="جست‌وجوی نامه" /></label>
        {write && <span className="cor-row"><button className="im-btn" onClick={() => setForm({ kind: 'in', projectId, letter: null, text: null })}><ArrowDownLeft size={14} /> ثبت وارده</button><button className="im-btn im-btn-primary" onClick={() => setForm({ kind: 'out', projectId, letter: null, text: null })}><PenLine size={14} /> نامهٔ جدید</button></span>}
      </div>
      {!signers && cs.can(projectId, 'write') && <p className="cor-note is-warn">{projectId === GENERAL ? 'برای نامه‌های دفتر' : 'برای این پروژه'} هنوز امضاکنندهٔ مجاز تعیین نشده است و نامه‌ای صادر نمی‌شود. مدیر سامانه در «تنظیمات ← افراد مجاز» امضاکننده را مشخص کند.</p>}
      {projectId === ALL && letters.length > 0 && projects.some((p) => cs.can(p.id, 'write')) && <p className="im-helper" style={{ margin: 0 }}>برای نوشتن یا ثبت نامه، پروژه{cs.can(GENERAL, 'write') && ` یا «${GENERAL_FA}»`} را از بالای صفحه انتخاب کنید.</p>}
      {list.length === 0 ? <div className="im-card im-empty"><Inbox size={26} aria-hidden /><p>{q ? 'نامه‌ای با این مشخصات پیدا نشد.' : folder === 'mine' ? 'نامه‌ای منتظر شما نیست.' : 'هنوز نامه‌ای اینجا نیست.'}</p></div>
        : <ul className="cor-list im-card">{list.slice(0, shown).map((l) => { const late = waitsReply(l, x.done) && l.replyBy! < today; return (
          <li key={l.id}><button type="button" onClick={() => setOpenId(l.id)} className={l.status === 'void' ? 'is-void' : ''}>
            <span className={`cor-dir is-${l.dir}`} title={l.dir === 'in' ? 'وارده' : 'صادره'}>{l.dir === 'in' ? <ArrowDownLeft size={15} aria-label="وارده" /> : <ArrowUpRight size={15} aria-label="صادره" />}</span>
            <span className="cor-main"><b>{l.subject || 'بدون موضوع'}</b><small>{party(l)}{projectId === ALL && ` · ${nameOf(l.projectId)}`}</small></span>
            <span className="cor-chips">{x.mine.has(l.id) && <Chip tone="warn">منتظر شما</Chip>}{late && <Chip tone="bad"><AlertTriangle size={11} /> بی‌پاسخ</Chip>}{l.urgent && <Chip tone="bad">فوری</Chip>}{l.secret && <Chip tone="warn">محرمانه</Chip>}{l.status !== 'issued' && l.status !== 'registered' && <Chip tone={STATUS_FA[l.status].tone}>{STATUS_FA[l.status].label}</Chip>}</span>
            <span className="cor-no"><b><bdi>{faDigits(l.no || l.theirNo) || '—'}</bdi></b><small>{fmtD(l.letterDate ?? l.createdAt.slice(0, 10))}</small></span>
          </button></li>) })}</ul>}
      {list.length > shown && <button className="im-btn" style={{ justifySelf: 'center' }} onClick={() => setShown((n) => n + STEP)}>نمایش بیشتر ({(list.length - shown).toLocaleString('fa-IR')} نامهٔ دیگر)</button>}
      {cur && !form && <LetterView letter={cur} onClose={() => setOpenId(null)} onEdit={edit} onReply={reply} onAnswer={(l) => { setOpenId(null); setForm({ kind: 'in', projectId: l.projectId, letter: null, text: null, answers: l }) }} onOpen={setOpenId} />}
      {form?.kind === 'out' && <LetterEditor projectId={form.projectId} project={nameOf(form.projectId)} letter={form.letter} text={form.text} start={form.start} onClose={close} />}
      {form?.kind === 'in' && <IncomingForm projectId={form.projectId} letter={form.letter} text={form.text} replyTo={form.answers} onClose={close} />}
    </div>
  )
}
