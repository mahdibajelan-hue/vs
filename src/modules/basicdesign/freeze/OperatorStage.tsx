import { useMemo, useState } from 'react'
import { BellRing, CalendarPlus, Check, FileText, Gavel, MessageSquarePlus, Plus, Printer, Send, Trash2, X } from 'lucide-react'
import { LetterField, LetterNo } from '../../correspondence/components/LetterField'
import { fileStepPaper } from '../../correspondence/lib/stepPaper'
import { useKnownLetters } from '../../correspondence/lib/useKnownLetters'
import { JalaliDateInput } from '../../../components/common/JalaliDateInput'
import { useMasterDataStore } from '../../masterdata/store/useMasterDataStore'
import { useExecutionStore } from '../../execution/store/useExecutionStore'
import { fa } from '../../execution/components/common'
import { jalaliText } from '../../execution/lib/periods'
import type { EngDocRow } from '../../execution/epcTypes'
import { Section } from '../../finance/components/fn'
import { FilePick } from '../FilePick'
import { dayCounter, ruleOf } from '../turnCore'
import { useBdStore } from '../useBdStore'
import { Dlg, DocPick, Dot, refuse } from './bits'
import { ANSWER_COLOR, ANSWER_FA, countAnswers, dueOf, packState, silenceStep, SILENCE_FA, SILENCE_NOTE, type Answer, type FreezeData, type Pack, type PackItem, type Silence } from './freezeCore'
import { printPack } from './printPack'
import { useFreezeStore } from './useFreezeStore'
import { W, isDetail, streamPatch } from '../words'

const NO_SIGN = 'این نامه با شماره و امضای شما صادر می‌شود و شما امضاکنندهٔ مجاز مکاتبات این پروژه نیستید. مدیر سامانه در «مکاتبات ← تنظیمات» امضاکنندگان را تعیین می‌کند.'
const projectName = (id: string) => useMasterDataStore.getState().projects.find((x) => x.id === id)?.officialName ?? ''
/** the paper is made after the step itself went through; when it fails, the card offers it again */
const paper = async (kind: 'pack' | 'remind', id: string, projectId: string) => { await fileStepPaper(`${isDetail() ? 'dd' : 'bd'}_${kind}`, id, projectName(projectId)); await useFreezeStore.getState().load(projectId) }

type P = { projectId: string; data: FreezeData; docs: EngDocRow[]; byId: Map<string, EngDocRow>; today: string }
export function OperatorStage(p: P) {
  const { data, today } = p, [make, setMake] = useState(false), late = useMemo(() => [...data.packs].sort((a, b) => Number(packState(b, today) === 'overdue') - Number(packState(a, today) === 'overdue') || b.no - a.no), [data.packs, today])
  return (
    <>
      <Section title="نظرخواهی رسمی از بهره‌بردار" hint="آخرین ویرایش مدارک با نامهٔ رسمی ارسال می‌شود و بهره‌بردار برای هر مدرک جداگانه پاسخ می‌دهد." action={data.head && <button type="button" className="im-btn im-btn-primary im-btn-sm" onClick={() => setMake(true)}><Send size={13} /> ارسال مدارک به بهره‌بردار</button>}>
        {!data.packs.length && <p className="bd-wl-none">{data.head ? 'هنوز مدرکی برای بهره‌بردار ارسال نشده است. مدارک را انتخاب و ارسال کنید؛ نامه با شمارهٔ «مکاتبات» خودکار ساخته می‌شود.' : 'هنوز مدرکی برای بهره‌بردار ارسال نشده است.'}</p>}
        <RuleLine projectId={p.projectId} data={data} />
      </Section>
      {late.map((k) => <PackCard key={k.id} k={k} {...p} />)}
      {make && <SendDialog {...p} onClose={() => setMake(false)} />}
    </>)
}

/** what the operator's silence means in this project; every package keeps the rule it was sent under */
function RuleLine({ projectId, data }: { projectId: string; data: FreezeData }) {
  const ex = useExecutionStore(), can = ex.can(projectId, '*') || ex.can(projectId, 'configure'), [edit, setEdit] = useState(false), r = data.rule
  const [f, setF] = useState(r)
  const save = async () => { if (f.silence !== 'meeting' && f.basis.trim().length < 5) return 'بند قرارداد یا دستورالعملی را بنویسید که به سکوت بهره‌بردار اثر می‌دهد.'; const ok = await ex.saveSettings(projectId, streamPatch({ bdOpDays: f.days, bdOpSilence: f.silence, bdOpBasis: f.basis.trim(), bdOpRemind: f.remind })); if (!ok) return 'ذخیره نشد.'; await useFreezeStore.getState().load(projectId); return null }
  return (
    <div className="fz-rule"><Gavel size={15} aria-hidden /><p><b>قاعدهٔ عدم پاسخ:</b> {SILENCE_FA[r.silence]}، پس از {fa(r.days)} روز کاری.{r.basis && <> مبنا: {r.basis}.</>} <span>{SILENCE_NOTE[r.silence]}</span></p>
      {can && <button type="button" className="im-btn im-btn-sm" onClick={() => { setF(r); setEdit(true) }}>تغییر قاعده</button>}
      {edit && <Dlg title="قاعدهٔ عدم پاسخ بهره‌بردار" sub="برای بسته‌هایی که از این پس ارسال می‌شوند. قاعدهٔ بسته‌های ارسال‌شده تغییر نمی‌کند." action="ذخیرهٔ قاعده" onSubmit={save} onClose={() => setEdit(false)}>
        <div className="fz-opts" role="radiogroup" aria-label="اثر سکوت">{(Object.keys(SILENCE_FA) as Silence[]).map((s) => <label key={s} className={f.silence === s ? 'on' : undefined}><input type="radio" name="silence" checked={f.silence === s} onChange={() => setF({ ...f, silence: s })} /><span><b>{SILENCE_FA[s]}</b><small>{SILENCE_NOTE[s]}</small></span></label>)}</div>
        <div className="bd-row"><label className="ex-lab">مهلت پاسخ (روز کاری)<input type="number" min={1} max={120} value={f.days} onChange={(e) => setF({ ...f, days: Number(e.target.value) })} style={{ width: 110 }} /></label>{f.silence === 'remind' && <label className="ex-lab">مهلت پس از یادآوری (روز کاری)<input type="number" min={1} max={60} value={f.remind} onChange={(e) => setF({ ...f, remind: Number(e.target.value) })} style={{ width: 110 }} /></label>}</div>
        {f.silence !== 'meeting' && <label className="ex-lab">مبنای قراردادی یا سازمانی (لازم)<input dir="auto" value={f.basis} placeholder="مثلاً بند ۱۸ شرح خدمات، یا دستورالعمل شمارهٔ …" onChange={(e) => setF({ ...f, basis: e.target.value })} /></label>}
      </Dlg>}
    </div>)
}

const DEFAULT_BODY = 'با سلام و احترام\nبه پیوست، آخرین ویرایش مدارک طراحی پایه مطابق فهرست زیر برای بررسی و اعلام نظر آن مدیریت ارسال می‌شود. خواهشمند است نظرها و تحفظات خود را به تفکیک شمارهٔ مدرک، حداکثر ظرف {days} روز کاری از تاریخ این نامه اعلام فرمایید. پس از تعیین تکلیف نظرها، طراحی پایه تثبیت می‌شود و هر تغییر بعدی فقط از مسیر رسمی مدیریت تغییر بررسی خواهد شد.'
function SendDialog({ projectId, data, docs, today, onClose }: P & { onClose: () => void }) {
  const run = useFreezeStore((s) => s.run), { sign, at } = useKnownLetters(projectId)
  const busy = useMemo(() => new Set([...data.packs.filter((k) => k.status === 'sent').flatMap((k) => k.items.filter((i) => i.answer === 'none').map((i) => i.doc_id)), ...data.freezes.filter((f) => f.status === 'signing' || f.status === 'frozen').flatMap((f) => f.docs.map((d) => d.doc_id))]), [data]), told = useMemo(() => new Set(data.packs.filter((k) => k.status === 'sent').flatMap((k) => k.items.map((i) => i.doc_id))), [data.packs])
  const list = docs.filter((d) => !busy.has(d.id) && d.cycles.some((c) => c.result !== 'withdrawn')), ok = (d: EngDocRow) => d.cycles.filter((c) => c.result !== 'withdrawn').pop()?.result === 'approved'
  const [sel, setSel] = useState(() => new Set(list.filter((d) => ok(d) && !told.has(d.id)).map((d) => d.id)))
  const [f, setF] = useState({ recipient: data.packs[0]?.recipient ?? '', subject: W('اعلام نظر دربارهٔ مدارک طراحی پایه'), days: data.rule.days, body: W(DEFAULT_BODY) })
  const early = list.filter((d) => sel.has(d.id) && !ok(d)).length
  const send = async () => {
    const r = await run('ex_bd_pack_send', { p_project: projectId, p: { recipient: f.recipient, subject: f.subject, letter_no: 'auto', letter_date: today, days: f.days, body: f.body.replace('{days}', fa(f.days)), docs: [...sel] } })
    if ('error' in r) return r.error
    await paper('pack', String(r.data), projectId)
    return null
  }
  return (
    <Dlg wide title="ارسال مدارک به بهره‌بردار" sub="مهلت پاسخ از تاریخ نامه و با تعطیلات ثبت‌شدهٔ پروژه شمرده می‌شود." onClose={onClose} onSubmit={send} disabled={!sel.size || !f.recipient.trim() || !f.subject.trim() || !sign} action={<><Send size={13} /> ثبت و ارسال {fa(sel.size)} مدرک</>} note="نامه با شمارهٔ «مکاتبات»، تاریخ امروز و امضای شما صادر می‌شود.">
      {at > 0 && !sign && <p className="bd-note is-bad">{NO_SIGN}</p>}
      <div className="bd-row"><label className="ex-lab" style={{ flex: '2 1 240px' }}>گیرنده<input dir="auto" autoFocus value={f.recipient} placeholder="نام شرکت یا مدیریت بهره‌بردار" onChange={(e) => setF({ ...f, recipient: e.target.value })} /></label><label className="ex-lab">مهلت (روز کاری)<input type="number" min={1} max={120} value={f.days} onChange={(e) => setF({ ...f, days: Number(e.target.value) })} style={{ width: 100 }} /></label></div>
      <label className="ex-lab">موضوع<input dir="auto" value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} /></label>
      <details className="bd-more"><summary>متن نامه</summary><textarea dir="auto" rows={6} className="fz-text" value={f.body} aria-label="متن نامه" onChange={(e) => setF({ ...f, body: e.target.value })} /></details>
      <DocPick docs={list} sel={sel} setSel={setSel} tag={(d) => (told.has(d.id) ? 'پیش‌تر ارسال شده' : ok(d) ? <Dot c="#16a34a">تأیید نهایی</Dot> : <Dot c="#d97706">در گردش</Dot>)} />
      {early > 0 && <p className="bd-note">{fa(early)}{W(' مدرک هنوز تأیید نهایی کارفرما را ندارد. اگر ویرایش آن پس از نظر بهره‌بردار تغییر کند، بررسی کنید که نظر تازه لازم است یا نه.')}</p>}
    </Dlg>)
}

const BAR: Answer[] = ['no_objection', 'comment', 'reservation', 'lapsed', 'none']
function PackCard({ k, projectId, data, byId, today }: P & { k: Pack }) {
  const run = useFreezeStore((s) => s.run), url = useBdStore((s) => s.fileUrl), ex = useExecutionStore(), project = useMasterDataStore((s) => s.projects.find((x) => x.id === projectId)?.officialName ?? '')
  const { sign } = useKnownLetters(projectId), [making, setMaking] = useState(false)
  const st = packState(k, today), c = countAnswers(k.items), may = k.status === 'sent' && (data.head || data.operator), step = data.head ? silenceStep(k, today) : null, count = useMemo(() => dayCounter({ ...ruleOf(ex.settings(projectId)).rule, mode: 'work' }), [ex, projectId])
  const left = count(today, dueOf(k)), [sel, setSel] = useState<Set<string>>(new Set()), [open, setOpen] = useState(st === 'waiting' || st === 'overdue'), [dlg, setDlg] = useState<'answer' | 'comment' | 'remind' | 'extend' | 'lapse' | 'void' | null>(null), [one, setOne] = useState<PackItem | null>(null)
  const free = k.items.filter((i) => i.answer === 'none' || i.answer === 'lapsed'), picked = free.filter((i) => sel.has(i.id))
  const show = async (path: string) => { const w = window.open('', '_blank'), u = await url(path); if (w && u) w.location.href = u; else w?.close() }
  return (
    <section className={`im-card fz-pack is-${st}`} aria-label={k.code}>
      <header><div><h3><bdi dir="ltr">{k.code}</bdi> {k.subject}</h3><p>{k.recipient} · نامهٔ <LetterNo projectId={projectId} no={k.letter_no} />، {jalaliText(k.letter_date)}{k.remind_no && <> · یادآوری <LetterNo projectId={projectId} no={k.remind_no} /></>} · {fa(k.items.length)} مدرک · {SILENCE_FA[k.rule.silence]}</p></div>
        <div className="fz-due">{st === 'void' ? 'باطل‌شده' : st === 'answered' ? <><Check size={14} /> پاسخ کامل</> : <><b>{fa(Math.abs(left))}</b> روز کاری {st === 'overdue' ? 'از مهلت گذشته' : 'تا پایان مهلت'}<small>{k.due2 ? `مهلت دوم: ${jalaliText(k.due2)}` : jalaliText(k.due_on)}</small></>}</div></header>
      <div className="fz-bar" role="img" aria-label={BAR.filter((a) => c[a]).map((a) => `${ANSWER_FA[a]} ${fa(c[a])}`).join('، ')}>{BAR.map((a) => c[a] > 0 && <i key={a} style={{ flex: c[a], background: ANSWER_COLOR[a] }} />)}</div>
      <div className="fz-legend">{BAR.map((a) => c[a] > 0 && <Dot key={a} c={ANSWER_COLOR[a]}>{ANSWER_FA[a]} {fa(c[a])}</Dot>)}<span className="fz-acts">
        {k.file_path && <button type="button" className="im-btn im-btn-sm" onClick={() => void show(k.file_path!)}><FileText size={13} /> نامه</button>}
        {!k.file_path && data.head && k.status === 'sent' && sign && <button type="button" className="im-btn im-btn-sm" disabled={making} onClick={() => { setMaking(true); void paper('pack', k.id, projectId).finally(() => setMaking(false)) }}><FileText size={13} /> ساخت فایل نامه</button>}
        <button type="button" className="im-btn im-btn-sm" onClick={() => void printPack(k, byId, project, projectId)}><Printer size={13} /> چاپ بسته</button>
        {step === 'remind' && <button type="button" className="im-btn im-btn-sm im-btn-primary" onClick={() => setDlg('remind')}><BellRing size={13} /> صدور نامهٔ یادآوری</button>}
        {step === 'lapse' && <button type="button" className="im-btn im-btn-sm im-btn-primary" onClick={() => setDlg('lapse')}><Gavel size={13} /> تعیین تکلیف بی‌پاسخ‌ها</button>}
        {step && <button type="button" className="im-btn im-btn-sm" onClick={() => setDlg('extend')}><CalendarPlus size={13} /> تمدید مهلت</button>}
        {data.head && k.status === 'sent' && k.items.every((i) => i.answer === 'none') && <button type="button" className="im-btn im-btn-sm" onClick={() => setDlg('void')}><Trash2 size={13} /> ابطال</button>}
        <button type="button" className="im-btn im-btn-sm" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'بستن مدارک' : 'مدارک و پاسخ‌ها'}</button></span></div>
      {open && <div className="bd-wl"><div className="bd-wl-wrap"><table className="bd-wl-t">
        <thead><tr>{may && <th className="k"><input type="checkbox" aria-label="انتخاب همهٔ بی‌پاسخ‌ها" checked={free.length > 0 && picked.length === free.length} disabled={!free.length} onChange={(e) => setSel(new Set(e.target.checked ? free.map((i) => i.id) : []))} /></th>}<th>مدرک</th><th className="w">عنوان</th><th>Rev</th><th>پاسخ</th><th className="h">تاریخ</th><th className="h">مستند</th><th /></tr></thead>
        <tbody>{k.items.map((i) => { const d = byId.get(i.doc_id), pts = data.points.filter((x) => x.item_id === i.id), now = d?.cycles.filter((x) => x.result !== 'withdrawn').pop(); return (
          <tr key={i.id}>{may && <td className="k">{free.includes(i) && <input type="checkbox" checked={sel.has(i.id)} onChange={() => setSel((s) => { const n = new Set(s); if (n.has(i.id)) n.delete(i.id); else n.add(i.id); return n })} aria-label={`انتخاب ${d?.docNo}`} />}</td>}
            <td className="code" dir="ltr">{d?.docNo ?? '—'}</td><td className="w" title={d?.title}>{d?.title}</td><td>{i.rev}{now && now.id !== i.cycle_id && <small title="ویرایش جاری مدرک"> ← {now.rev}</small>}</td><td><Dot c={ANSWER_COLOR[i.answer]}>{ANSWER_FA[i.answer]}</Dot>{pts.length > 0 && <small> ({fa(pts.length)} نظر{pts.some((x) => x.status !== 'settled') ? `، ${fa(pts.filter((x) => x.status !== 'settled').length)} باز` : ''})</small>}</td>
            <td className="h">{i.answer_on ? jalaliText(i.answer_on) : '—'}{i.answer_on && i.answer !== 'lapsed' && i.answer_on > dueOf(k) && <small title="پس از پایان مهلت"> دیر</small>}</td><td className="h" title={i.note || undefined}>{i.source === 'letter' ? <>نامهٔ <LetterNo projectId={projectId} no={i.ref_no} /></> : i.source === 'account' ? i.answer_name : i.note || '—'}</td>
            <td className="a">{now?.filePath && <button type="button" title="باز کردن فایل" aria-label={`فایل ${d?.docNo}`} onClick={() => void show(d!.cycles.find((x) => x.id === i.cycle_id)?.filePath ?? now.filePath!)}><FileText size={14} /></button>}{i.file_path && <button type="button" title={`فایل پاسخ: ${i.file_name}`} aria-label={`فایل پاسخ ${d?.docNo}`} onClick={() => void show(i.file_path!)}><FileText size={14} /></button>}{may && <button type="button" className="cm" title="ثبت نظر یا تحفظ" aria-label={`ثبت نظر برای ${d?.docNo}`} onClick={() => { setOne(i); setDlg('comment') }}><MessageSquarePlus size={14} /></button>}</td></tr>) })}</tbody></table></div>
        {may && picked.length > 0 && <div className="bd-bar"><b>{fa(picked.length)} مدرک</b><button type="button" className="im-btn im-btn-primary im-btn-sm" onClick={() => setDlg('answer')}><Check size={13} /> بدون نظر</button></div>}</div>}
      {(dlg === 'answer' || dlg === 'comment') && <AnswerDialog projectId={projectId} own={data.operator} items={dlg === 'comment' && one ? [one] : picked} points={dlg === 'comment'} byId={byId} onDone={() => setSel(new Set())} onClose={() => { setDlg(null); setOne(null) }} />}
      {dlg && dlg !== 'answer' && dlg !== 'comment' && <ActDialog k={k} act={dlg} silent={c.none} data={data} sign={sign} run={async (act, p) => { const e = refuse(await run('ex_bd_pack_act', { p_id: k.id, p_act: act, p })); if (!e && act === 'remind') await paper('remind', k.id, projectId); return e }} onClose={() => setDlg(null)} />}
    </section>)
}

function AnswerDialog({ projectId, own, items, points, byId, onDone, onClose }: { projectId: string; own: boolean; items: PackItem[]; points: boolean; byId: Map<string, EngDocRow>; onDone: () => void; onClose: () => void }) {
  const run = useFreezeStore((s) => s.run), upload = useBdStore((s) => s.upload), [rows, setRows] = useState<{ body: string; kind: 'comment' | 'reservation' }[]>([{ body: '', kind: 'comment' }]), [m, setM] = useState({ ref: '', date: '', by: '' }), [file, setFile] = useState<File | null>(null)
  const send = async () => {
    let path: string | null = null
    if (file) { const u = await upload(projectId, file); if ('error' in u) return u.error; path = u.path }
    const e = refuse(await run('ex_bd_pack_answer', { p_items: items.map((i) => i.id), p_points: points ? rows.filter((r) => r.body.trim()) : [], p: { ref_no: m.ref, ref_date: m.date || null, by_name: m.by, file_path: path, file_name: file?.name ?? null } })); if (!e) onDone(); return e
  }
  const d = byId.get(items[0]?.doc_id ?? '')
  return (
    <Dlg wide={points} title={points ? 'نظرها و تحفظات بهره‌بردار' : `ثبت «بدون نظر» برای ${fa(items.length)} مدرک`} sub={points && d ? <><bdi>{d.docNo}</bdi> Rev {items[0].rev} — {d.title}</> : undefined} onClose={onClose} onSubmit={send} action={points ? 'ثبت نظرها' : 'ثبت پاسخ'} disabled={(points && !rows.some((r) => r.body.trim())) || (!own && (!m.ref.trim() || !m.date))}>
      {points && <>{rows.map((r, i) => <div key={i} className="fz-pt"><textarea dir="auto" rows={2} autoFocus={i === 0} value={r.body} aria-label={`نظر ${fa(i + 1)}`} placeholder="متن نظر، با شمارهٔ صفحه یا بند" onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, body: e.target.value } : x)))} /><select value={r.kind} aria-label="نوع" onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, kind: e.target.value as 'comment' } : x)))}><option value="comment">نظر</option><option value="reservation">تحفظ</option></select>{rows.length > 1 && <button type="button" className="im-btn im-btn-sm" aria-label="حذف" onClick={() => setRows(rows.filter((_, j) => j !== i))}><X size={13} /></button>}</div>)}
        <div className="bd-row"><button type="button" className="im-btn im-btn-sm" onClick={() => setRows([...rows, { body: '', kind: 'comment' }])}><Plus size={13} /> نظر دیگر</button><span className="im-helper" style={{ margin: 0 }}>«تحفظ» یعنی بهره‌بردار با ادامهٔ کار مخالف نیست، اما ملاحظهٔ خود را محفوظ نگه می‌دارد.</span></div></>}
      {own ? <p className="im-helper" style={{ margin: 0 }}>پاسخ با نام شما و تاریخ امروز ثبت می‌شود.</p> : <div className="bd-row"><label className="ex-lab">شمارهٔ نامهٔ پاسخ<LetterField projectId={projectId} dir="in" value={m.ref} onChange={(ref, date) => setM({ ...m, ref, date: date ?? m.date })} /></label><label className="ex-lab">تاریخ نامه<JalaliDateInput value={m.date} onChange={(v) => setM({ ...m, date: v })} /></label><label className="ex-lab" style={{ flex: '1 1 180px' }}>اعلام‌کننده (اختیاری)<input dir="auto" value={m.by} onChange={(e) => setM({ ...m, by: e.target.value })} /></label></div>}
      <div className="bd-row"><span>فایل پاسخ (اختیاری): <FilePick file={file} label="فایل پاسخ" onPick={setFile} /></span></div>
    </Dlg>)
}

const ACT = { remind: ['صدور نامهٔ یادآوری', 'مهلت دوم از امروز شمرده می‌شود.'], extend: ['تمدید مهلت پاسخ', ''], lapse: ['تعیین تکلیف مدارک بی‌پاسخ', ''], void: ['ابطال بسته', 'نامه و مدارک در سوابق می‌ماند.'] } as const
function ActDialog({ k, act, silent, data, sign, run, onClose }: { k: Pack; sign: boolean; act: keyof typeof ACT; silent: number; data: FreezeData; run: (act: string, p: Record<string, unknown>) => Promise<string | null>; onClose: () => void }) {
  const [t, setT] = useState(''), [days, setDays] = useState(5), final = data.reviews.filter((r) => r.status === 'final'), [rv, setRv] = useState(final[0]?.id ?? ''), meet = act === 'lapse' && k.rule.silence === 'meeting'
  return (
    <Dlg title={ACT[act][0]} sub={ACT[act][1] || <><bdi>{k.code}</bdi> · {fa(silent)} مدرک بی‌پاسخ</>} danger={act === 'void'} action={ACT[act][0]} onClose={onClose} onSubmit={() => run(act, { reason: t, letter_no: 'auto', days, review_id: meet ? rv : null })} disabled={act === 'remind' ? !sign : act === 'lapse' ? t.trim().length < 10 || (meet && !rv) : !t.trim()}>
      {act === 'lapse' && <p className="bd-note">{SILENCE_NOTE[k.rule.silence]}{k.rule.basis && ` مبنا: ${k.rule.basis}`}</p>}
      {meet && (final.length ? <label className="ex-lab">جلسهٔ بازبینی<select value={rv} onChange={(e) => setRv(e.target.value)}>{final.map((r) => <option key={r.id} value={r.id}>{r.code} — {r.title}</option>)}</select></label> : <p className="bd-note is-bad">هنوز جلسهٔ بازبینی با صورت‌جلسهٔ نهایی ثبت نشده است. آن را در مرحلهٔ «بازبینی طراحی» برگزار یا پیوند کنید.</p>)}
      {act === 'remind' && <p className={sign ? 'bd-note' : 'bd-note is-bad'}>{sign ? `نامهٔ یادآوری برای ${k.recipient} پیرو نامهٔ ${k.letter_no}، با فهرست مدارک بی‌پاسخ، شمارهٔ «مکاتبات» و امضای شما صادر می‌شود.` : NO_SIGN}</p>}
      {act === 'extend' && <label className="ex-lab">روز کاری اضافه<input type="number" min={1} max={60} value={days} onChange={(e) => setDays(Number(e.target.value))} style={{ width: 110 }} /></label>}
      {act !== 'remind' && <label className="ex-lab">{act === 'lapse' ? 'تصمیم و دلیل (در گواهی چاپ می‌شود)' : 'دلیل'}<textarea dir="auto" rows={3} className="fz-text" value={t} onChange={(e) => setT(e.target.value)} /></label>}
    </Dlg>)
}
