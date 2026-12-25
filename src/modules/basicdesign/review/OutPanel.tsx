import { useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { Download, FileSpreadsheet, FileText, Loader2, Mail, Package, Plus, RefreshCw, Sparkles, Trash2, X } from 'lucide-react'
import { letterUrl } from '../../correspondence/lib/letterPaper'
import { useKnownLetters } from '../../correspondence/lib/useKnownLetters'
import { useCorStore } from '../../correspondence/store/useCorStore'
import { LetterNo } from '../../correspondence/components/LetterField'
import { JalaliDateInput } from '../../../components/common/JalaliDateInput'
import { useAuthStore } from '../../../store/useAuthStore'
import { fa } from '../../execution/components/common'
import { jalaliText } from '../../execution/lib/periods'
import { loadMySignature } from '../../../lib/userSignature'
import type { BdComment } from '../bdFlow'
import { useOpenFile } from '../BdDocCycle'
import { useBdStore } from '../useBdStore'
import { Attach, Warn } from './CommentPanel'
import { askAi, NO_AI } from './ai'
import { dirOf, keepTags } from './faText'
import { ATTACH, countsOf, suggestBody, suggestSubject, type AttachKind, type BdLetter, type LetterFacts } from './letterCore'
import type { OutCtx } from './outputs'
import { partiesOf } from '../../../lib/paperParties'
import { byPlace, isOfficial, STATUS } from './reviewCore'
import type { OutLang } from './sheet'
import { W, isDetail } from '../words'

const LANGS: [OutLang, string][] = [['fa', 'فارسی'], ['en', 'انگلیسی'], ['both', 'دوزبانه']]
export const LangSeg = ({ v, on }: { v: OutLang; on: (l: OutLang) => void }) => <div className="rv-seg" role="radiogroup" aria-label="زبان خروجی">{LANGS.map(([k, l]) => <button key={k} type="button" role="radio" aria-checked={v === k} onClick={() => on(k)}>{l}</button>)}</div>
const outs = () => import('./outputs')

/** what goes out of the review: the reply sheet and the cover letters */
export function OutPanel({ ctx, projectId, roots, names }: { ctx: OutCtx; projectId: string; roots: BdComment[]; names: Map<string, string> }) {
  const { letters, canApprove, cstep } = useBdStore(), openFile = useOpenFile()
  const [lang, setLang] = useState<OutLang>('fa'), [only, setOnly] = useState(false), [drafts, setDrafts] = useState(false), [busy, setBusy] = useState(''), [err, setErr] = useState('')
  const [edit, setEdit] = useState<BdLetter | 'new' | null>(null)
  const mine = letters.filter((l) => l.cycleId === ctx.cycle.id), set = roots.filter((c) => isOfficial(c.status) && (drafts || c.status !== 'draft') && (!only || c.cycleId === ctx.cycle.id)), base = `${ctx.doc.docNo}_Rev${ctx.cycle.rev}`
  const run = async (key: string, f: () => Promise<unknown>) => { setBusy(key); setErr(''); try { await f() } catch (e) { setErr(e instanceof Error ? e.message : 'ساخت فایل ناموفق بود.') } setBusy('') }
  const sheet = (kind: 'xlsx' | 'pdf') => run(kind, async () => { const o = await outs(), s = [{ doc: ctx.doc, roots: set, replies: ctx.replies }], q = { lang, project: ctx.project, today: ctx.today, sub: `${ctx.doc.docNo} · Rev ${ctx.cycle.rev}`, parties: kind === 'pdf' ? await partiesOf(ctx.projectId) : undefined }; if (kind === 'xlsx') o.saveFile(await o.sheetXlsx(s, q), `${base}_ReplySheet.xlsx`, o.XLSX); else o.saveFile(await o.sheetPdf(s, q) as BlobPart, `${base}_ReplySheet.pdf`, o.PDF) })
  const act = (l: BdLetter, a: string, note = '') => run(a + l.id, async () => { const r = await cstep('ex_bd_letter_act', { p_id: l.id, p_act: a, p_note: note }); if ('error' in r) throw new Error(r.error) })
  const pack = (l: BdLetter) => run('zip' + l.id, async () => { const o = await outs(); o.saveFile(await o.letterPackage(l, ctx, roots.filter((c) => l.commentIds.includes(c.id))) as BlobPart, `${l.letterNo || 'letter'}_${base}.zip`, 'application/zip') })
  return (
    <div className="rv-round">
      <section>
        <h3>Reply Sheet</h3>
        <p className="rv-mute">همیشه از کامنت‌های خود مدرک ساخته می‌شود؛ پاسخ‌ها و وضعیت‌ها به‌روز است.</p>
        <LangSeg v={lang} on={setLang} />
        <label className="rv-check"><input type="checkbox" checked={only} onChange={(e) => setOnly(e.target.checked)} /> فقط کامنت‌های Rev {ctx.cycle.rev}</label>
        {roots.some((c) => c.status === 'draft') && <label className="rv-check"><input type="checkbox" checked={drafts} onChange={(e) => setDrafts(e.target.checked)} /> پیش‌نویس‌های ارسال‌نشده هم باشد (برای کنترل داخلی)</label>}
        <div className="rv-line"><button type="button" className="im-btn im-btn-sm rv-main" disabled={!!busy || !set.length} onClick={() => void sheet('xlsx')}>{busy === 'xlsx' ? <Loader2 size={13} className="animate-spin" /> : <FileSpreadsheet size={13} aria-hidden />} Excel</button><button type="button" className="im-btn im-btn-sm im-btn-ghost" disabled={!!busy || !set.length} onClick={() => void sheet('pdf')}>{busy === 'pdf' ? <Loader2 size={13} className="animate-spin" /> : <FileText size={13} aria-hidden />} PDF</button><span className="rv-mute">{fa(set.length)} کامنت</span></div>
      </section>
      <section>
        <h3>نامه‌های رسمی (Cover Letter)</h3>
        {!mine.length && <p className="rv-mute">{canApprove ? 'برای این ارسال نامه‌ای تهیه نشده است.' : 'نامه‌ای صادر نشده است.'}</p>}
        {mine.map((l) => (
          <div key={l.id} className="rv-letter">
            <div><Mail size={15} aria-hidden /><span><b>{l.letterNo ? <LetterNo projectId={projectId} no={l.letterNo} /> : 'پیش‌نویس بدون شماره'}</b><small>{l.letterDate ? jalaliText(l.letterDate) : 'بدون تاریخ'} · {fa(l.commentIds.length)} کامنت · {LANGS.find((x) => x[0] === l.lang)?.[1]}</small></span><em className={`is-${l.status}`}>{l.status === 'draft' ? 'پیش‌نویس' : l.status === 'issued' ? 'صادرشده' : 'باطل'}</em></div>
            <div className="rv-line">
              {l.status === 'draft' && canApprove && <button type="button" className="im-btn im-btn-sm rv-main" onClick={() => setEdit(l)}>ویرایش و صدور</button>}
              {l.filePath && <button type="button" className="im-btn im-btn-sm im-btn-ghost" onClick={() => void openFile(l.filePath!)}><FileText size={13} aria-hidden /> نامه</button>}
              {l.status !== 'void' && <button type="button" className="im-btn im-btn-sm im-btn-ghost" disabled={!!busy} title="نامه و پیوست‌ها در یک فایل ZIP" onClick={() => void pack(l)}>{busy === 'zip' + l.id ? <Loader2 size={13} className="animate-spin" /> : <Package size={13} aria-hidden />} بستهٔ کامل</button>}
              {canApprove && l.status === 'issued' && <button type="button" className="im-btn im-btn-sm im-btn-danger" disabled={!!busy} onClick={() => { const w = window.prompt('دلیل ابطال نامه:'); if (w?.trim()) void act(l, 'void', w) }}>ابطال</button>}
              {canApprove && l.status === 'draft' && <button type="button" className="rv-x" aria-label="حذف پیش‌نویس" disabled={!!busy} onClick={() => { if (window.confirm('پیش‌نویس نامه حذف شود؟')) void act(l, 'delete') }}><Trash2 size={14} /></button>}
            </div>
          </div>))}
        {canApprove && <button type="button" className="im-btn im-btn-sm im-btn-ghost" onClick={() => setEdit('new')}><Plus size={13} aria-hidden /> نامهٔ تازه</button>}
      </section>
      {err && <p className="rv-err" role="alert">{err}</p>}
      {edit && <LetterEditor key={edit === 'new' ? 'new' : edit.id} ctx={ctx} projectId={projectId} roots={roots} names={names} letter={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
    </div>
  )
}

function LetterEditor({ ctx, projectId, roots, names, letter, onClose }: { ctx: OutCtx; projectId: string; roots: BdComment[]; names: Map<string, string>; letter: BdLetter | null; onClose: () => void }) {
  const { cstep, upload, contract, routing } = useBdStore(), me = useAuthStore((s) => s.profile?.fullName ?? ''), { sign: maySign, at: known } = useKnownLetters(projectId)
  const pool = useMemo(() => roots.filter((c) => c.cycleId === ctx.cycle.id && isOfficial(c.status)).sort(byPlace), [roots, ctx.cycle.id])
  const factsFor = (ids: string[], replyBy: string | null): LetterFacts & { trDateEn: string; replyByEn: string } => ({ docNo: ctx.doc.docNo, title: ctx.doc.title, rev: ctx.cycle.rev, tr: ctx.tr?.code ?? '—', trDate: ctx.tr ? jalaliText(ctx.tr.issuedOn) : '—', trDateEn: ctx.tr?.issuedOn ?? '—', result: ctx.cycle.result === 'withdrawn' ? 'pending' : ctx.cycle.result, ...countsOf(pool.filter((c) => ids.includes(c.id))), replyBy: replyBy ? jalaliText(replyBy) : '', replyByEn: replyBy ?? '' })
  const [l, setL] = useState<BdLetter>(() => {
    if (letter) return letter
    const ids = pool.map((c) => c.id), f = factsFor(ids, null)
    return { id: '', cycleId: ctx.cycle.id, docId: ctx.doc.id, lang: 'fa', letterNo: '', letterDate: null, recipient: contract?.consultant ? `شرکت محترم ${contract.consultant}` : W('مشاور محترم طراح'), subject: suggestSubject('fa', f), body: suggestBody('fa', f), signerName: me, signerTitle: routing.myTitle, replyBy: null, commentIds: ids, attachments: [{ kind: 'marked' }, { kind: 'sheet' }], status: 'draft', filePath: null, fileName: null, createdAt: '', issuedAt: null, log: [] }
  })
  // the text follows the choices until someone writes in it
  const [own, setOwn] = useState(!!letter), [busy, setBusy] = useState(''), [err, setErr] = useState(''), [id, setId] = useState(letter?.id ?? ''), [offer, setOffer] = useState('')
  const put = (p: Partial<BdLetter>, retext = false) => setL((x) => { const n = { ...x, ...p }; if (!retext || own) return n; const f = factsFor(n.commentIds, n.replyBy); return { ...n, subject: suggestSubject(n.lang, f), body: suggestBody(n.lang, f) } })
  const redo = () => { const f = factsFor(l.commentIds, l.replyBy); setOwn(false); put({ subject: suggestSubject(l.lang, f), body: suggestBody(l.lang, f) }) }
  const has = (k: AttachKind) => l.attachments.some((a) => a.kind === k)
  const chosen = pool.filter((c) => l.commentIds.includes(c.id)), pending = ctx.cycle.result === 'pending'
  const guard = async (key: string, f: () => Promise<void>) => { setBusy(key); setErr(''); try { await f() } catch (e) { setErr(e instanceof Error ? e.message : 'انجام نشد.') } setBusy('') }
  const save = async () => { const r = await cstep('ex_bd_letter_save', { p_cycle: ctx.cycle.id, p_id: id || null, p: { lang: l.lang, letter_no: l.letterNo, letter_date: l.letterDate || null, recipient: l.recipient, subject: l.subject, body: l.body, signer_name: l.signerName, signer_title: l.signerTitle, reply_by: l.replyBy || null, comment_ids: l.commentIds, attachments: l.attachments } }); if ('error' in r) throw new Error(r.error); setId(r.data as string); return r.data as string }
  const model = async () => { const o = await outs(); return { o, m: o.letterModel(l, ctx, chosen) } }
  const issue = () => guard('issue', async () => {
    if (!window.confirm(W('نامه با نام و امضای شما شماره بخورد و صادر شود؟ پس از صدور، متن آن قفل می‌شود و مشاور طراح آن را می‌بیند.'))) return
    const mine = await loadMySignature()
    if (!mine && !window.confirm('نمونه‌امضای شما در پروفایل ثبت نشده است و جای امضا خالی می‌ماند. ادامه می‌دهید؟')) return
    const lid = await save(), g = await useCorStore.getState().sourceNumber(isDetail() ? 'dd_letter' : 'bd_letter', lid)
    if (!g) throw new Error('شمارهٔ نامه از مکاتبات گرفته نشد.')
    const out = { letterNo: g.no, letterDate: g.letterDate, signerName: g.fromName, signerTitle: g.fromTitle || l.signerTitle }
    setL((x) => ({ ...x, ...out }))
    const o = await outs(), m = o.letterModel({ ...l, ...out }, ctx, chosen); m.sign = mine; m.url = letterUrl(g.code, g.check)
    const name = `${g.no.replace(/[^\w.-]+/g, '-') || 'letter'}.pdf`
    const u = await upload(projectId, new File([await o.letterPdf(m) as BlobPart], name, { type: 'application/pdf' })); if ('error' in u) throw new Error(u.error)
    const r = await cstep('ex_bd_letter_act', { p_id: lid, p_act: 'issue', p_note: '', p_file_path: u.path, p_file_name: name }); if ('error' in r) throw new Error(r.error)
    onClose()
  })
  const missing = [!l.recipient.trim() && 'گیرنده', !l.subject.trim() && 'موضوع', !l.body.trim() && 'متن'].filter(Boolean) as string[]
  const rtl = l.lang !== 'en'
  return createPortal(
    <div className="im-root rv-root rv-modal" style={{ ['--im-accent' as string]: '#0d9488' }} dir="rtl" role="dialog" aria-modal="true" aria-label="نامهٔ رسمی" onKeyDown={(e) => { if (e.key === 'Escape') e.stopPropagation() }}>
      <header className="rv-top"><b style={{ flex: 1 }}>نامهٔ رسمی — <bdi>{ctx.doc.docNo}</bdi> Rev {ctx.cycle.rev}</b><LangSeg v={l.lang} on={(lang) => put({ lang }, true)} /><button type="button" className="rv-x" aria-label="بستن" onClick={() => { if (id || !own || window.confirm('نامهٔ ذخیره‌نشده کنار گذاشته شود؟')) onClose() }}><X size={17} /></button></header>
      <div className="rv-lbody">
        <form className="rv-lform rv-round" onSubmit={(e) => e.preventDefault()}>
          <section><h3>مشخصات نامه</h3><div className="rv-grid">
            <p className="rv-mute" style={{ gridColumn: '1 / -1' }}>{l.letterNo ? <>شمارهٔ <bdi>{l.letterNo}</bdi> برای این نامه رزرو شده است.</> : 'شماره و تاریخ هنگام صدور از «مکاتبات» داده می‌شود.'}</p>
            <label style={{ gridColumn: '1 / -1' }}>گیرنده<input dir="auto" value={l.recipient} onChange={(e) => put({ recipient: e.target.value })} /></label>
            <label style={{ gridColumn: '1 / -1' }}>موضوع<input dir="auto" value={l.subject} onChange={(e) => { setOwn(true); put({ subject: e.target.value }) }} /></label>
            <label>مهلت پاسخ یا ارسال مجدد<JalaliDateInput value={l.replyBy ?? ''} onChange={(v) => put({ replyBy: v || null }, true)} /></label></div></section>
          {known > 0 && !maySign && <Warn>شما امضاکنندهٔ مجاز مکاتبات این پروژه نیستید. نامه را بنویسید و ذخیره کنید تا امضاکنندهٔ مجاز آن را صادر کند.</Warn>}
          <section><h3>کامنت‌های نامه ({fa(chosen.length)} از {fa(pool.length)})</h3>
            {pending && <Warn>وضعیت مدرک هنوز ثبت نشده است؛ نامه را می‌توان نوشت، اما پس از ثبت وضعیت صادر می‌شود.</Warn>}
            <div className="rv-choose">{pool.map((c) => <label key={c.id} className="rv-check"><input type="checkbox" checked={l.commentIds.includes(c.id)} onChange={(e) => put({ commentIds: e.target.checked ? [...l.commentIds, c.id] : l.commentIds.filter((x) => x !== c.id) }, true)} /><b style={{ color: STATUS[c.status].color }}>{names.get(c.id)}</b><span dir={dirOf(c.body)}>{keepTags(c.body)}</span></label>)}{!pool.length && <p className="rv-mute">در این ارسال کامنتی نیست.</p>}</div></section>
          <section><h3>متن</h3><textarea rows={11} dir={rtl ? 'rtl' : 'ltr'} value={l.body} aria-label="متن نامه" onChange={(e) => { setOwn(true); put({ body: e.target.value }) }} />{own && <button type="button" className="rv-link" onClick={redo}><RefreshCw size={12} aria-hidden /> بازنویسی با متن پیشنهادی</button>}<button type="button" className="rv-link" disabled={!!busy || !l.body.trim()} onClick={() => void guard('ai', async () => { const r = await askAi<{ text: string }>('letter', { body: l.body, lang: l.lang, facts: factsFor(l.commentIds, l.replyBy) }); if (!r?.text) throw new Error(NO_AI); setOffer(r.text) })}>{busy === 'ai' ? <Loader2 size={12} className="animate-spin" /> : <Sparkles size={12} aria-hidden />} بهبود متن با دستیار</button>{offer && <div className="rv-ai"><b>پیشنهاد دستیار</b><p style={{ whiteSpace: 'pre-line' }} dir={dirOf(offer)}>{offer}</p><div className="rv-line"><button type="button" className="rv-link" onClick={() => { setOwn(true); put({ body: offer }); setOffer('') }}>جایگزینی متن نامه</button><button type="button" className="rv-link" onClick={() => setOffer('')}>نادیده گرفتن</button></div></div>}</section>
          <section><h3>پیوست‌ها</h3>{(['marked', 'sheet', 'clean', 'native'] as const).map((k) => { const off = (k === 'native' && !ctx.cycle.nativePath) || ((k === 'marked' || k === 'clean') && !ctx.cycle.filePath); return <label key={k} className="rv-check"><input type="checkbox" disabled={off} checked={has(k) && !off} onChange={(e) => put({ attachments: e.target.checked ? [...l.attachments, { kind: k }] : l.attachments.filter((a) => a.kind !== k) })} /> {ATTACH[k].fa}{off && ' (بارگذاری نشده)'}</label> })}
            {l.attachments.filter((a) => a.kind === 'file').map((a) => <span key={a.path} className="rv-file">{a.name}<button type="button" aria-label="برداشتن پیوست" onClick={() => put({ attachments: l.attachments.filter((x) => x !== a) })}><X size={12} /></button></span>)}
            <Attach file={null} label={busy === 'file' ? 'در حال بارگذاری…' : 'افزودن مستندات تکمیلی'} onPick={(f) => { if (f) void guard('file', async () => { const u = await upload(projectId, f); if ('error' in u) throw new Error(u.error); setL((x) => ({ ...x, attachments: [...x.attachments, { kind: 'file', path: u.path, name: f.name }] })) }) }} /></section>
        </form>
        <div className="rv-lview"><article dir={rtl ? 'rtl' : 'ltr'}>
          <header><b>{rtl ? 'شرکت مهندسی و توسعهٔ گاز ایران' : 'Iranian Gas Engineering & Development Co.'}</b><span>{rtl ? 'شماره' : 'No.'}: <bdi>{l.letterNo || '………'}</bdi><br />{rtl ? 'تاریخ' : 'Date'}: {l.letterDate ? (rtl ? jalaliText(l.letterDate) : l.letterDate) : '………'}</span></header>
          <h4 dir="auto">{l.recipient}</h4><h5 dir="auto">{rtl ? 'موضوع' : 'Subject'}: {l.subject}</h5>
          {l.body.split('\n').map((t, i) => <p key={i} dir={t.trim() ? dirOf(t) : undefined}>{keepTags(t) || '\u00a0'}</p>)}
          <ol>{l.attachments.map((a, i) => <li key={i}>{a.kind === 'file' ? a.name : rtl ? ATTACH[a.kind].fa : ATTACH[a.kind].en}</li>)}</ol>
          <footer><b>{l.signerName || '………'}</b><span>{l.signerTitle}</span></footer>
        </article></div>
      </div>
      <div className="rv-lbar">{err && <span className="rv-err" role="alert">{err}</span>}{!err && missing.length > 0 && <span className="rv-mute">برای صدور لازم است: {missing.join('، ')}</span>}<span style={{ flex: 1 }} />
        <button type="button" className="im-btn im-btn-sm im-btn-ghost" disabled={!!busy} onClick={() => void guard('docx', async () => { const { o, m } = await model(); o.saveFile(await o.letterDocx(m) as BlobPart, `${l.letterNo || ctx.doc.docNo}_letter.docx`, o.DOCX) })}>{busy === 'docx' ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} aria-hidden />} Word</button>
        <button type="button" className="im-btn im-btn-sm im-btn-ghost" disabled={!!busy} onClick={() => void guard('pdf', async () => { const { o, m } = await model(); o.saveFile(await o.letterPdf(m) as BlobPart, `${l.letterNo || ctx.doc.docNo}_letter.pdf`, o.PDF) })}>{busy === 'pdf' ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} aria-hidden />} PDF</button>
        <button type="button" className="im-btn im-btn-sm im-btn-ghost" disabled={!!busy} onClick={() => void guard('save', async () => { await save(); onClose() })}>{busy === 'save' && <Loader2 size={13} className="animate-spin" />} ذخیرهٔ پیش‌نویس</button>
        <button type="button" className="im-btn im-btn-sm rv-main" disabled={!!busy || pending || !maySign || missing.length > 0} onClick={() => void issue()}>{busy === 'issue' && <Loader2 size={13} className="animate-spin" />} امضا و صدور</button></div>
    </div>, document.body)
}
