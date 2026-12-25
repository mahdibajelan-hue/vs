import { letterUrl } from '../lib/letterPaper'
import { viewPaper } from '../lib/viewPaper'
import { useCallback, useEffect, useState } from 'react'
import { Ban, Check, FileText, Forward, Link2, Loader2, Mail, Paperclip, PenLine, Reply, Trash2, Undo2 } from 'lucide-react'
import { ModalPortal } from '../../../components/common/ModalPortal'
import { JalaliDateInput } from '../../../components/common/JalaliDateInput'
import { tehranDateTime } from '../../../lib/today'
import { useAuthStore } from '../../../store/useAuthStore'
import { Chip, faDigits, fmtD } from '../../finance/components/fn'
import { useCorStore, type Opened } from '../store/useCorStore'
import { supabase } from '../../../lib/supabaseClient'
import { useMasterDataStore } from '../../masterdata/store/useMasterDataStore'
import { fileStepPaper, type StepModule } from '../lib/stepPaper'
import { DEFAULT_LAYOUT, GENERAL, USE_FA, isStepLetter, isTransmittal, sourceFa, PURPOSE_FA, STATUS_FA, STEP_FA, answered, party, recipientLines, thread, waitsReply } from '../lib/model'
import type { CorLetter, RefPurpose } from '../types'
import { PeoplePick, useProjectPeople } from './PeoplePick'
import { Receipts } from './Receipts'
import { TransmittalSigns } from './TransmittalSigns'

/** the public page that answers whether the letter is genuine, for whoever holds or sent it */
function CopyLink({ url }: { url: string }) {
  const [done, setDone] = useState(false)
  return <button className="im-btn" title="پیوند صفحهٔ عمومی بررسی اصالت این نامه" onClick={() => void navigator.clipboard.writeText(url).then(() => { setDone(true); setTimeout(() => setDone(false), 2000) }, () => window.prompt('پیوند استعلام', url))}>{done ? <Check size={14} /> : <Link2 size={14} />} {done ? 'کپی شد' : 'پیوند استعلام'}</button>
}

type Ask = null | 'refer' | 'done' | 'return' | 'void' | 'cover'
/** One opened letter: the paper, the exchange it belongs to, who it was given to and what became of it. */
export function LetterView({ letter: l, unread, onClose, onEdit, onReply, onAnswer, onOpen }: { letter: CorLetter; unread: boolean; onClose: () => void; onEdit: (l: CorLetter, o: Opened) => void; onReply: (l: CorLetter) => void; onAnswer: (l: CorLetter) => void; onOpen: (id: string) => void }) {
  const cs = useCorStore(), me = useAuthStore((s) => s.profile?.id)
  const [o, setO] = useState<Opened | null>(null)
  const [ask, setAsk] = useState<Ask>(null)
  const [busy, setBusy] = useState(false)
  const [text, setText] = useState(''), [who, setWho] = useState<string[]>([]), [purpose, setPurpose] = useState<RefPurpose>('action'), [due, setDue] = useState('')
  const open = cs.open, referStep = cs.referStep
  const people = useProjectPeople(l.projectId)
  const reload = useCallback(async () => setO(await open(l.id)), [open, l.id])
  useEffect(() => { let on = true; setO(null); setAsk(null); void open(l.id).then((x) => { if (on) setO(x) }); return () => { on = false } }, [open, l.id, l.status])
  const [uses, setUses] = useState<{ kind: string; title: string; on_date: string | null }[]>([])
  useEffect(() => { let on = true; setUses([]); void supabase.rpc('cor_uses', { p_letter: l.id }).then(({ data }) => { if (on && Array.isArray(data)) setUses(data as typeof uses) }); return () => { on = false } }, [l.id])
  const project = useMasterDataStore((s) => s.projects.find((p) => p.id === l.projectId)?.officialName ?? '')
  const makePaper = async () => { setBusy(true); const e = await fileStepPaper(l.sourceModule as StepModule, l.sourceId!, project); if (e) window.alert(e); else if (cs.projectId) await cs.load(cs.projectId); setBusy(false) }
  // no stored file: a letter of ours, or a transmittal, is still shown from the register; of a received letter only its file is the letter
  const noFile = !l.filePath && l.status !== 'draft' && l.status !== 'to_sign', canShow = noFile && (l.dir === 'out' || isTransmittal(l.sourceModule))
  const show = () => { if (o && !viewPaper(l, o.text, o.text.layout ?? (cs.templates.find((t) => t.isDefault) ?? cs.templates[0])?.layout ?? DEFAULT_LAYOUT, project, l.projectId === GENERAL ? undefined : l.projectId)) window.alert('مرورگر پنجره را بست؛ باز شدن پنجره (Pop-up) را برای این سایت مجاز کنید.') }
  const mine = o?.referrals.find((r) => r.toUser === me && !r.doneAt)
  // opening it is reading it: a letter only for information is done with that
  useEffect(() => { if (mine && !mine.seenAt) void referStep(mine.id, 'seen') }, [mine?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (unread) void cs.markRead([l.id], true) }, [l.id]) // eslint-disable-line react-hooks/exhaustive-deps
  const write = cs.can(l.projectId, 'write'), manage = cs.can(l.projectId, 'manage'), iSign = l.signerId === me
  const live = l.status === 'issued' || l.status === 'registered', pending = l.status === 'draft' || l.status === 'to_sign'
  const chain = thread(cs.letters, l.id), nameOf = (id: string | null) => (id ? cs.names.get(id)?.name ?? '—' : '—')
  const start = (a: Ask) => { setAsk(a); setText(a === 'cover' ? l.coverNo : ''); setWho([]); setPurpose('action'); setDue(a === 'cover' ? l.coverDate ?? '' : '') }
  const run = async (f: () => Promise<boolean>, end = false) => { setBusy(true); const ok = await f(); setBusy(false); if (ok) { setAsk(null); if (end) onClose(); else await reload() } }
  const submit = () => run(async () => ask === 'refer' ? cs.refer(l.id, who, purpose, text, due || null) : ask === 'done' ? cs.referStep(mine!.id, 'done', text) : ask === 'cover' ? cs.setCover(l.id, text, due || null) : cs.step(l.id, ask as 'return' | 'void', text), ask === 'return')
  const facts: [string, string][] = [
    ['پروژه و تاریخ', fmtD(l.letterDate)], ...(l.dir === 'in' ? [['فرستنده', [l.fromName, l.fromTitle, l.fromOrg].filter(Boolean).join('، ')], ['شمارهٔ فرستنده', [l.theirNo, l.theirDate && fmtD(l.theirDate)].filter(Boolean).join(' · ')]] as [string, string][] : [['گیرنده', recipientLines(l).join('، ')], ['امضاکننده', [l.fromName || nameOf(l.signerId), l.fromTitle].filter(Boolean).join('، ')]] as [string, string][]),
    ['مهلت پاسخ', l.replyBy ? fmtD(l.replyBy) : ''], ['نامهٔ پوششی', [l.coverNo, l.coverDate && fmtD(l.coverDate)].filter(Boolean).join(' · ')], ['علت ابطال', l.voidReason],
  ]
  facts[0][0] = l.dir === 'in' ? 'تاریخ دریافت' : 'تاریخ'
  return (
    <ModalPortal className="cor-root">
      <div className="im-overlay" onClick={(e) => { if (e.target === e.currentTarget && !ask) onClose() }}>
        <div className="im-modal fn-form" style={{ maxWidth: 860 }} role="dialog" aria-modal="true" aria-label={`نامهٔ ${l.no || 'پیش‌نویس'}`}>
          <div className="im-modal-head"><div style={{ display: 'grid', gap: 5 }}><div className="im-modal-title">{l.subject || 'بدون موضوع'}</div><div className="cor-chips"><b className="num"><bdi>{faDigits(l.no || (l.sourceModule && l.theirNo) || 'بدون شماره')}</bdi></b><Chip tone={STATUS_FA[l.status].tone}>{STATUS_FA[l.status].label}</Chip><Chip>{isTransmittal(l.sourceModule) ? 'ترانسمیتال' : l.dir === 'in' ? 'وارده' : 'صادره'}</Chip>{l.urgent && <Chip tone="bad">فوری</Chip>}{l.secret && <Chip tone="warn">محرمانه</Chip>}</div></div><button className="im-modal-close" onClick={onClose} aria-label="بستن">✕</button></div>
          {mine && ask !== 'done' && <div className="cor-note is-warn cor-row"><span><b>{nameOf(mine.fromUser)}</b> این نامه را {PURPOSE_FA[mine.purpose]} به شما ارجاع داده است{mine.note ? `: ${mine.note}` : '.'}{mine.due && ` (مهلت ${fmtD(mine.due)})`}</span>{mine.purpose !== 'info' && <button className="im-btn im-btn-primary im-btn-sm" onClick={() => start('done')}><Check size={13} /> {mine.purpose === 'reply' ? 'نوشتن پاسخ' : 'انجام شد'}</button>}</div>}
          {l.returnNote && pending && <p className="cor-note is-warn"><b>علت برگشت:</b> {l.returnNote}</p>}
          <dl className="cor-facts">{facts.filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
          {noFile && !isTransmittal(l.sourceModule) && <p className="im-helper" style={{ margin: 0 }}>{canShow ? 'فایل امضاشدهٔ این نامه در سامانه نیست؛ «نمایش نامه» آن را از متن ثبت‌شده می‌سازد.' : 'برای این نامه فایلی ثبت نشده است.'}</p>}
          <div className="cor-acts">
            {l.filePath && <button className="im-btn im-btn-primary" onClick={() => void cs.openFile(l.fileBucket, l.filePath!, l.id)}><FileText size={14} /> باز کردن نامه</button>}
            {canShow && o && <button className="im-btn im-btn-primary" onClick={show}><FileText size={14} /> {isTransmittal(l.sourceModule) ? 'نمایش ترانسمیتال' : 'نمایش نامه'}</button>}
            {!l.filePath && l.status === 'issued' && iSign && l.sourceId && isStepLetter(l.sourceModule) && <button className="im-btn im-btn-primary" disabled={busy} onClick={() => void makePaper()}>{busy ? <Loader2 size={14} className="animate-spin" /> : <FileText size={14} />} ساخت فایل نامه</button>}
            {pending && !l.sourceModule && write && o && (l.status === 'draft' || iSign) && <button className="im-btn im-btn-primary" onClick={() => onEdit(l, o)}><PenLine size={14} /> {l.status === 'to_sign' ? 'بررسی و امضا' : 'ویرایش و ادامه'}</button>}
            {l.status === 'to_sign' && (iSign || l.createdBy === me || manage) && <button className="im-btn" onClick={() => start('return')}><Undo2 size={14} /> برگشت برای اصلاح</button>}
            {o && live && <CopyLink url={letterUrl(o.text.code, o.text.checkCode)} />}
            {live && <button className="im-btn" onClick={() => start('refer')}><Forward size={14} /> ارجاع</button>}
            {live && write && (l.dir === 'in' ? <button className="im-btn" onClick={() => onReply(l)}><Reply size={14} /> نوشتن پاسخ</button> : <button className="im-btn" onClick={() => onAnswer(l)}><Reply size={14} /> ثبت پاسخ دریافتی</button>)}
            {l.status === 'issued' && write && <button className="im-btn" onClick={() => start('cover')}>نامهٔ پوششی</button>}
            {waitsReply(l, answered(cs.letters)) && write && <button className="im-btn" disabled={busy} onClick={() => { if (window.confirm('دیگر منتظر پاسخ این نامه نیستید؟')) void run(() => cs.step(l.id, 'nofollow')) }}>پیگیری لازم نیست</button>}
            {live && cs.reads && !unread && l.createdBy !== me && l.signerId !== me && <button className="im-btn" onClick={() => { void cs.markRead([l.id], false); onClose() }}><Mail size={14} /> خوانده‌نشده بماند</button>}
            {(live || (pending && l.no)) && !l.sourceModule && (iSign || manage) && <button className="im-btn im-btn-danger" onClick={() => start('void')}><Ban size={14} /> ابطال</button>}
            {pending && !l.no && !l.sourceModule && (l.createdBy === me || manage) && <button className="im-btn im-btn-danger" disabled={busy} onClick={() => { if (window.confirm('این پیش‌نویس حذف شود؟')) void run(() => cs.step(l.id, 'delete'), true) }}><Trash2 size={14} /> حذف</button>}
          </div>
          {ask && <div className="cor-ask">
            <b>{{ refer: 'ارجاع نامه', done: mine?.purpose === 'reply' ? 'پاسخ به نامه' : 'نتیجهٔ ارجاع', return: 'برگشت برای اصلاح', void: 'ابطال نامه', cover: 'نامهٔ پوششی در پرگار' }[ask]}</b>
            {ask === 'refer' && <><PeoplePick list={people.filter((p) => p.id !== me)} value={who} onChange={setWho} /><div className="fn-form-grid"><div className="im-field"><label htmlFor="cv-p">برای</label><select id="cv-p" value={purpose} onChange={(e) => setPurpose(e.target.value as RefPurpose)}>{Object.entries(PURPOSE_FA).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div><div className="im-field"><label>مهلت</label><JalaliDateInput value={due} onChange={setDue} /></div></div></>}
            {ask === 'cover' ? <div className="fn-form-grid"><div className="im-field"><label htmlFor="cv-c">شمارهٔ نامه در پرگار</label><input id="cv-c" value={text} onChange={(e) => setText(e.target.value)} /></div><div className="im-field"><label>تاریخ</label><JalaliDateInput value={due} onChange={setDue} /></div></div>
              : <div className="im-field"><label htmlFor="cv-x">{ask === 'refer' ? 'دستور' : ask === 'done' ? (mine?.purpose === 'reply' ? 'متن پاسخ (پس از ثبت قابل تغییر نیست)' : 'چه کاری انجام شد؟') : 'علت'}</label><textarea id="cv-x" rows={2} value={text} onChange={(e) => setText(e.target.value)} /></div>}
            {ask === 'refer' && l.secret && <p className="im-helper">این نامه محرمانه است؛ افراد انتخاب‌شده به آن دسترسی پیدا می‌کنند.</p>}
            <div className="cor-row" style={{ justifyContent: 'flex-end' }}><button className="im-btn im-btn-ghost" onClick={() => setAsk(null)}>انصراف</button><button className="im-btn im-btn-primary" disabled={busy || (ask === 'refer' ? !who.length : !text.trim())} onClick={() => void submit()}>{busy && <Loader2 size={13} className="animate-spin" />} ثبت</button></div>
          </div>}
          {!o ? <div className="im-skeleton" style={{ height: 90, borderRadius: 12 }} /> : <>
            {(live || l.status === 'void') && <Receipts letter={l} opened={o} onChange={reload} />}
            {isTransmittal(l.sourceModule) && <TransmittalSigns letter={l} />}
            {o.text.body.trim() && <section className="cor-sec"><h3>{l.dir === 'in' ? 'خلاصه' : 'متن'}</h3><p className="cor-body">{o.text.body}</p></section>}
            {o.text.attachments.length > 0 && <section className="cor-sec"><h3>پیوست‌ها</h3><div className="cor-files">{o.text.attachments.map((f) => <span key={f.path} className="cor-file"><button type="button" onClick={() => void cs.openFile(l.fileBucket, f.path, l.id)}><Paperclip size={11} /> {f.name}</button></span>)}</div></section>}
            {o.text.cc.trim() && <section className="cor-sec"><h3>رونوشت</h3><p className="cor-body">{o.text.cc}</p></section>}
            {o.text.ccList?.some((c) => c.user && !c.shown) && <section className="cor-sec"><h3>رونوشت بدون درج نام روی نامه</h3><p className="cor-body">{o.text.ccList.filter((c) => c.user && !c.shown).map((c) => [[c.honor, c.name].filter(Boolean).join(' '), c.title, c.note].filter(Boolean).join('، ')).join('\n')}</p><p className="im-helper">این بخش را فقط نویسنده، امضاکننده، مدیر مکاتبات و خود این اشخاص می‌بینند.</p></section>}
            {chain.length > 1 && <section className="cor-sec"><h3>رشتهٔ مکاتبه</h3><ol className="cor-chain">{chain.map((x) => <li key={x.id} className={x.id === l.id ? 'on' : ''}><button type="button" disabled={x.id === l.id} onClick={() => onOpen(x.id)}><span>{x.dir === 'in' ? 'وارده' : 'صادره'}</span><b><bdi>{faDigits(x.no || 'پیش‌نویس')}</bdi></b><span>{x.subject}</span><small>{party(x)} · {fmtD(x.letterDate)}</small></button></li>)}</ol></section>}
            {uses.length > 0 && <section className="cor-sec"><h3>مرتبط با</h3><ul className="cor-log">{uses.map((u, i) => <li key={i}><span>{USE_FA[u.kind] ?? u.kind}: {u.title}</span><small>{u.on_date && fmtD(u.on_date)}</small></li>)}</ul></section>}
            {o.referrals.length > 0 && <section className="cor-sec"><h3>ارجاع‌ها</h3><ul className="cor-refs">{o.referrals.map((r) => <li key={r.id}><span><b>{nameOf(r.fromUser)}</b> ← <b>{nameOf(r.toUser)}</b> · {PURPOSE_FA[r.purpose]}{r.due && ` · مهلت ${fmtD(r.due)}`}{r.note && <small>{r.note}</small>}{r.answer && <small className="ok">نتیجه: {r.answer}</small>}</span><Chip tone={r.doneAt ? 'good' : r.seenAt ? 'warn' : 'neutral'}>{r.doneAt ? (r.purpose === 'info' ? 'دیده شد' : 'انجام شد') : r.seenAt ? 'دیده شد' : 'دیده نشده'}</Chip></li>)}</ul></section>}
            <details className="cor-sec"><summary>گردش نامه</summary><ul className="cor-log">{o.events.map((e) => <li key={e.id}><span>{STEP_FA[e.step] ?? e.step}{e.note && `: ${e.note}`}</span><small>{nameOf(e.byUser)} · {tehranDateTime(e.at)}</small></li>)}{l.sourceModule && <li><span>محل تهیه: {sourceFa(l.sourceModule)}</span></li>}</ul></details>
          </>}
        </div>
      </div>
    </ModalPortal>
  )
}
