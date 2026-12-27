import { useState } from 'react'
import { Printer } from 'lucide-react'
import { Chip, Section, fmtD } from '../../../finance/components/fn'
import { JalaliDateInput } from '../../../../components/common/JalaliDateInput'
import { todayTehran } from '../../../../lib/today'
import { useAuthStore } from '../../../../store/useAuthStore'
import { act, useInspectors } from '../../lib/itp/api'
import { PAYER_FA, attendText } from '../../lib/control/thirdParty'
import { inspectionFromRow } from '../../lib/control/rows'
import { inspectionRequestHtml } from '../../lib/control/formPapers'
import { usePaperParties } from '../../../../lib/paperParties'
import { openPrintDocument } from '../../../../lib/printWindow'
import { RESULT_FA, VERDICT_FA, VISIT_MOVE_FA, visitLook, visitMoves, type Dossier, type FileRef, type Point, type PointResult, type ResultRow, type Verdict, type Visit, type VisitMove } from '../../lib/itp/model'
import { Area, Field, FileLinks, Files, RuleTag, Sheet, fa } from './bits'

const pointsOf = (d: Dossier, v: Visit): Point[] => v.point_ids.flatMap((id) => d.itps.flatMap((i) => i.points).find((p) => p.id === id) ?? [])

/** Every request for these goods with its report, analysis and decision; the next step of each belongs to one side. */
export function VisitsTab({ d, reload }: { d: Dossier; reload: () => void }) {
  const uid = useAuthStore((s) => s.profile?.id ?? null), today = todayTehran(), parties = usePaperParties(d.master_project_id)
  const letter = (v: Visit) => openPrintDocument(inspectionRequestHtml(inspectionFromRow(v as unknown as Parameters<typeof inspectionFromRow>[0]), { project: d.project ?? '', parties, poNo: d.po_number }), { print: true, delay: 700 })
  const [go, setGo] = useState<{ v: Visit; move: VisitMove } | null>(null)
  return (
    <Section title="درخواست‌ها و گزارش‌های بازرسی" hint="درخواست تازه از «ایستگاه‌ها» ثبت می‌شود: ایستگاه‌ها را تیک بزنید و «درخواست بازرسی» را انتخاب کنید.">
      {!d.visits.length && <p className="im-helper">هنوز درخواستی ثبت نشده است.</p>}
      <div className="qd-cards">{d.visits.map((v) => {
        const moves = d.status === 'open' && !d.book_locked ? visitMoves(v, d.sides, uid, today) : [], res = new Map(v.results.map((r) => [r.point, r])), last = v.log.at(-1)
        return (
          <article key={v.id} className={v.status === 'cancelled' ? 'off' : ''}>
            <header><b><bdi dir="ltr">{v.req_no}</bdi> <small>{v.mode === 'docs' ? 'بررسی مدارک' : 'بازدید'}</small></b><Chip tone={visitLook(v).tone}>{visitLook(v).label}</Chip></header>
            <ul className="qd-results">{pointsOf(d, v).map((p) => { const r = res.get(p.id); return <li key={p.id}><RuleTag rule={p.rule} /><b dir="ltr">{p.no}</b><span dir="auto">{p.title}</span>{r && <Chip tone={RESULT_FA[r.result].tone}>{RESULT_FA[r.result].label}</Chip>}{r?.note && <p dir="auto">{r.note}{r.action && <em> اقدام پیشنهادی: {r.action}</em>}</p>}</li> })}</ul>
            <dl className="qd-kv">
              <div><dt>درخواست</dt><dd>{v.requested_name} · {fmtD(v.requested_at.slice(0, 10))}</dd></div>
              {v.mode === 'visit' && <div><dt>زمان و محل</dt><dd>{v.visited_on ? `انجام شد ${fmtD(v.visited_on)}` : v.agreed_on ? `هماهنگ‌شده ${fmtD(v.agreed_on)}` : `پیشنهادی ${fmtD(v.wanted_on)}`} {v.wanted_time} · <span dir="auto">{v.place}</span></dd></div>}
              {v.inspector && <div><dt>بازرس</dt><dd>{v.inspector} · {v.agency}</dd></div>}
              {v.payer && v.agency && <div><dt>هزینه با</dt><dd>{PAYER_FA[v.payer]}</dd></div>}
              {v.arranger === 'contractor' && v.agency && v.mode === 'visit' && <div><dt>رونوشت مشاور</dt><dd>{attendText(v.attend, v.attend_note)}</dd></div>}
            </dl>
            {v.ready_note && <p dir="auto">{v.ready_note}</p>}<FileLinks files={v.attachments} />
            {last?.note && (v.status === 'returned' || v.status === 'cancelled' || last.step === 'back') && <p className="mt-warn-line" dir="auto">{last.step === 'back' ? 'برگشت به بازرس: ' : 'علت: '}{last.note}</p>}
            {v.report_note && <div className="qd-part"><h4>گزارش {v.report_no && <bdi dir="ltr">{v.report_no}</bdi>} <small>{v.reported_name} · {fmtD(v.report_on)}</small></h4><p dir="auto">{v.report_note}</p>{v.advice && <p dir="auto">توصیه: {v.advice}</p>}<FileLinks files={v.report_files} /></div>}
            {v.analysis.summary && v.analysed_name && v.report_no && <div className="qd-part"><h4>تحلیل مشاور {v.analysis_no && <bdi dir="ltr">{v.analysis_no}</bdi>} <small>{v.analysed_name} · {fmtD(v.analysis_on)}</small></h4><p dir="auto">{v.analysis.summary}</p>{([['یافته‌ها', v.analysis.findings], ['ریسک', v.analysis.risks], ['پیشنهاد', v.analysis.advice]] as const).map(([l, t]) => t && <p key={l} dir="auto">{l}: {t}</p>)}{v.analysis.verdict && <Chip tone={VERDICT_FA[v.analysis.verdict].tone}>{VERDICT_FA[v.analysis.verdict].label}</Chip>}{v.referred && <small> به کارفرما ارجاع شد</small>}<FileLinks files={v.cover_files} /></div>}
            {v.decision && v.decided_name && (v.decided_name !== v.analysed_name || v.decision_note) && <div className="qd-part"><h4>تصمیم کارفرما <small>{v.decided_name} · {fmtD(v.decided_at?.slice(0, 10))}</small></h4><Chip tone={VERDICT_FA[v.decision].tone}>{VERDICT_FA[v.decision].label}</Chip>{v.decision_note && <p dir="auto">{v.decision_note}</p>}</div>}
            {(moves.length > 0 || v.mode === 'visit') && <footer>{moves.map((m, n) => <button key={m} className={`im-btn im-btn-sm${n === 0 && m !== 'cancel' && !(m === 'assign' && v.status === 'assigned') ? ' im-btn-primary' : ''}`} onClick={() => setGo({ v, move: m })}>{m !== 'assign' ? VISIT_MOVE_FA[m] : v.status === 'assigned' ? 'تغییر بازرس' : v.arranger === 'contractor' ? 'دعوت بازرس' : VISIT_MOVE_FA[m]}</button>)}{v.mode === 'visit' && v.status !== 'cancelled' && <button className="im-btn im-btn-sm" onClick={() => letter(v)}><Printer size={13} /> {v.arranger === 'contractor' ? 'نامهٔ دعوت بازرس' : 'نامهٔ درخواست'}</button>}</footer>}
          </article>
        )
      })}</div>
      {go && (go.move === 'fix' ? <RequestSheet d={d} points={pointsOf(d, go.v)} edit={go.v} onClose={() => { setGo(null); reload() }} /> : go.move === 'assign' ? <AssignSheet d={d} v={go.v} onClose={() => { setGo(null); reload() }} /> : go.move === 'review' ? <ReviewSheet d={d} v={go.v} onClose={() => { setGo(null); reload() }} />
        : go.move === 'analyse' ? <AnalyseSheet d={d} v={go.v} onClose={() => { setGo(null); reload() }} /> : go.move === 'attend' ? <AttendSheet v={go.v} onClose={() => { setGo(null); reload() }} /> : <NoteSheet v={go.v} move={go.move} onClose={() => { setGo(null); reload() }} />)}
    </Section>
  )
}
const step = (v: Visit, s: string, p: Record<string, unknown>, what: string) => act('mtl_visit_step', { p_id: v.id, p_step: s, p }, what)

/** the contractor's request for the ticked stations: when and where, and each paper the plan asks for */
export function RequestSheet({ d, points, edit, onClose }: { d: Dossier; points: Point[]; edit?: Visit; onClose: () => void }) {
  const visit = points.some((p) => p.rule === 'H' || p.rule === 'W'), days = d.itps.find((i) => i.status === 'approved')?.notice_days ?? 0
  const soon = (() => { const t = new Date(`${todayTehran()}T00:00:00Z`); t.setUTCDate(t.getUTCDate() + days); return t.toISOString().slice(0, 10) })()
  const [on, setOn] = useState(edit?.wanted_on ?? soon), [time, setTime] = useState(edit?.wanted_time ?? ''), [place, setPlace] = useState(edit?.place ?? (d.place || d.manufacturer)), [contact, setContact] = useState(edit?.contact ?? ''), [note, setNote] = useState(edit?.ready_note ?? ''), [files, setFiles] = useState<FileRef[]>(edit?.attachments ?? [])
  // the contract gives the inspector to the contractor: the request is the invitation itself, the consultant has a copy
  const own = d.tpi === 'contractor', { data: people } = useInspectors(d.master_project_id), today = todayTehran(), live = people.filter((x) => x.active && (!x.valid_until || x.valid_until >= today)), [who, setWho] = useState('')
  const papers = points.flatMap((p) => p.papers.map((x) => ({ p, x }))), missing = papers.filter(({ p, x }) => !files.some((f) => f.paper === x && (!f.point || f.point === p.id)))
  const blocked = (visit && (!on || !place.trim())) || missing.length > 0 || (!visit && !files.length)
  return (
    <Sheet title={edit ? `اصلاح درخواست ${edit.req_no}` : visit ? (own ? 'دعوت بازرس شخص ثالث' : 'درخواست بازدید بازرس') : 'درخواست بررسی مدارک'} subtitle={edit?.status === 'returned' ? `علت برگشت: ${edit.log.at(-1)?.note ?? ''}` : undefined} submitLabel={!own || !visit ? 'ارسال به مشاور' : who ? 'دعوت بازرس و رونوشت به مشاور' : 'ثبت؛ بازرس را بعداً تعیین می‌کنم'} disabled={blocked} onClose={onClose}
      onSubmit={() => act('mtl_dossier_request', { p_dossier: d.id, p_id: edit?.id ?? null, p: { points: points.map((p) => p.id), wanted_on: visit ? on : null, wanted_time: time, place, contact, note, files, ...(own && visit && who ? { inspector: who } : {}) } }, 'درخواست بازرسی')}>
      <ul className="qd-results">{points.map((p) => <li key={p.id}><RuleTag rule={p.rule} /><b dir="ltr">{p.no}</b><span dir="auto">{p.title}</span></li>)}</ul>
      {visit && own && <><p className="im-helper">طبق تنظیم این پروژه، بازرس را پیمانکار می‌گیرد و هزینهٔ آن را می‌پردازد. این درخواست به تأیید مشاور نیاز ندارد؛ یک رونوشت جهت اطلاع برای مشاور می‌رود تا اگر خواست در بازرسی شرکت کند.</p><Field label="بازرس" hint={!live.length ? 'هنوز بازرسی تعریف نشده است؛ از «ساخت، بازرسی و مدارک ← بازرسان» اضافه کنید.' : undefined}><select aria-label="بازرس" value={who} onChange={(e) => setWho(e.target.value)}><option value="">بعداً تعیین می‌کنم</option>{live.map((x) => <option key={x.id} value={x.id}>{x.name} · {x.agency}</option>)}</select></Field></>}
      {visit && <div className="fn-form-grid"><Field label={own ? 'تاریخ بازدید' : 'تاریخ پیشنهادی بازدید'} required hint={on && on < soon ? `زودتر از مهلت ${fa(days)} روزهٔ ITP است؛ اگر بازرس نرسد، Witness با مدارک بسته نمی‌شود` : undefined}><JalaliDateInput value={on} onChange={setOn} /></Field><Field label="ساعت"><input value={time} onChange={(e) => setTime(e.target.value)} /></Field><Field label="محل بازدید" required><input dir="auto" value={place} onChange={(e) => setPlace(e.target.value)} /></Field><Field label="رابط سازنده و تلفن"><input dir="auto" value={contact} onChange={(e) => setContact(e.target.value)} /></Field></div>}
      {papers.length > 0 && <div className="qd-papers"><b>مدارک لازم این ایستگاه‌ها</b>{papers.map(({ p, x }) => <div key={p.id + x} className={missing.some((m) => m.p === p && m.x === x) ? 'miss' : ''}><span><bdi dir="ltr">{p.no}</bdi> <span dir="auto">{x}</span></span><Files projectId={d.master_project_id} files={files} onChange={setFiles} paper={x} point={p.id} label="بارگذاری" /></div>)}</div>}
      <Field label={papers.length ? 'مدارک دیگر' : 'مدارک پیوست'} required={!visit && !papers.length}><Files projectId={d.master_project_id} files={files} onChange={setFiles} /></Field>
      <Field label="آمادگی سازنده و کنترل‌های داخلی انجام‌شده"><Area label="آمادگی سازنده" value={note} onChange={setNote} /></Field>
    </Sheet>
  )
}

function AssignSheet({ d, v, onClose }: { d: Dossier; v: Visit; onClose: () => void }) {
  const { data, loading } = useInspectors(d.master_project_id), today = todayTehran(), live = data.filter((x) => x.active && (!x.valid_until || x.valid_until >= today))
  const [who, setWho] = useState(v.inspector_id ?? ''), [on, setOn] = useState(v.agreed_on ?? v.wanted_on ?? today), [note, setNote] = useState(v.call_note), [payer, setPayer] = useState<string>(v.payer && v.agency ? v.payer : 'consultant'), own = v.arranger === 'contractor'
  return (
    <Sheet title={`${own ? 'دعوت' : 'تخصیص'} بازرس برای ${v.req_no}`} subtitle={v.mode === 'visit' ? `پیشنهاد پیمانکار: ${fmtD(v.wanted_on)} ${v.wanted_time}` : 'بررسی مدارک؛ بازدید لازم نیست'} submitLabel={own ? 'دعوت بازرس و رونوشت به مشاور' : 'تخصیص'} disabled={!who || (v.mode === 'visit' && !on)} onClose={onClose} onSubmit={() => step(v, 'assign', { inspector: who, agreed_on: v.mode === 'visit' ? on : null, note, payer }, 'تخصیص بازرس')}>
      <Field label="بازرس" required hint={!loading && !live.length ? 'هنوز بازرس فعالی برای این پروژه تعریف نشده است؛ از «ساخت، بازرسی و مدارک ← بازرسان» اضافه کنید.' : 'از همین لحظه، بازرس این کالا و درخواست را در صفحهٔ خود می‌بیند.'}><select aria-label="بازرس" value={who} onChange={(e) => setWho(e.target.value)}><option value="">انتخاب کنید</option>{live.map((x) => <option key={x.id} value={x.id}>{x.name} · {x.agency}{x.open ? ` (${fa(x.open)} کار باز)` : ''}</option>)}</select></Field>
      <div className="fn-form-grid">{v.mode === 'visit' && <Field label="تاریخ قطعی بازدید" required><JalaliDateInput value={on} onChange={setOn} /></Field>}{!own && <Field label="هزینهٔ بازرسی با"><select aria-label="هزینه با" value={payer} onChange={(e) => setPayer(e.target.value)}>{Object.entries(PAYER_FA).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>}</div>
      <Field label="توضیح برای بازرس"><Area label="توضیح برای بازرس" rows={2} value={note} onChange={setNote} /></Field>
    </Sheet>
  )
}

/** the consultant's answer to the copy: comes or not. Nothing waits for it */
function AttendSheet({ v, onClose }: { v: Visit; onClose: () => void }) {
  const [on, setOn] = useState<boolean | null>(v.attend), [note, setNote] = useState(v.attend_note)
  return (
    <Sheet title={`رونوشت بازرسی ${v.req_no}`} subtitle={`${v.inspector} · ${v.agency} · ${fmtD(v.agreed_on)} ${v.wanted_time} · ${v.place}`} submitLabel="ثبت پاسخ" disabled={on == null} onClose={onClose} onSubmit={() => step(v, 'attend', { attend: on, note }, 'پاسخ به رونوشت')}>
      <p className="im-helper">این بازرسی را پیمانکار هماهنگ کرده است و منتظر پاسخ شما نمی‌ماند. گزارش بازرس پس از بازدید برای تحلیل نزد شما می‌آید.</p>
      <div className="im-seg" role="radiogroup" aria-label="حضور"><button type="button" role="radio" aria-checked={on === true} className={on === true ? 'on' : ''} onClick={() => setOn(true)}>شرکت می‌کنم</button><button type="button" role="radio" aria-checked={on === false} className={on === false ? 'on' : ''} onClick={() => setOn(false)}>شرکت نمی‌کنم</button></div>
      <Field label="توضیح" hint="مثلاً نام نماینده و زمان رسیدن"><Area label="توضیح" rows={2} value={note} onChange={setNote} /></Field>
    </Sheet>
  )
}

/** a result for each station with the words it needs; the inspector's page and the consultant's review share it */
export function ResultRows({ points, value, onChange, choices }: { points: Pick<Point, 'id' | 'no' | 'title' | 'rule' | 'criteria'>[]; value: ResultRow[]; onChange: (r: ResultRow[]) => void; choices: PointResult[] }) {
  const of = (id: string) => value.find((r) => r.point === id)
  const set = (id: string, p: Partial<ResultRow>) => { const old = of(id) ?? { point: id, result: 'accepted' as PointResult, note: '' }; onChange([...value.filter((r) => r.point !== id), { ...old, ...p }]) }
  return (
    <div className="qd-rate">{points.map((p) => { const r = of(p.id); return (
      <fieldset key={p.id}><legend><RuleTag rule={p.rule} /> <b dir="ltr">{p.no}</b> <span dir="auto">{p.title}</span></legend>
        {p.criteria && <p className="im-helper" dir="auto">معیار پذیرش: {p.criteria}</p>}
        <div className="qd-choice" role="radiogroup" aria-label={`نتیجهٔ ایستگاه ${p.no}`}>{choices.map((c) => <button key={c} type="button" role="radio" aria-checked={r?.result === c} className={`t-${RESULT_FA[c].tone}${r?.result === c ? ' on' : ''}`} onClick={() => set(p.id, { result: c })}>{RESULT_FA[c].label}</button>)}</div>
        {r && r.result !== 'accepted' && <><Area rows={2} label={`شرح نتیجهٔ ایستگاه ${p.no}`} placeholder={r.result === 'rejected' ? 'مغایرت چیست؟ *' : r.result === 'comments' ? 'کامنت‌ها *' : 'علت *'} value={r.note} onChange={(note) => set(p.id, { note })} />{r.result !== 'not_done' && <Area rows={1} label={`اقدام پیشنهادی ایستگاه ${p.no}`} placeholder="اقدام پیشنهادی یا اصلاحی" value={r.action ?? ''} onChange={(action) => set(p.id, { action })} />}</>}
      </fieldset>
    ) })}</div>
  )
}
export const resultsReady = (points: { id: string }[], rows: ResultRow[]) => points.every((p) => { const r = rows.find((x) => x.point === p.id); return !!r && (r.result === 'accepted' || !!r.note.trim()) })

function ReviewSheet({ d, v, onClose }: { d: Dossier; v: Visit; onClose: () => void }) {
  const pts = pointsOf(d, v), witness = pts.some((p) => p.rule === 'W')
  const [rows, setRows] = useState<ResultRow[]>([]), [note, setNote] = useState(''), [files, setFiles] = useState<FileRef[]>([])
  return (
    <Sheet title={witness ? 'بستن Witness بدون حضور بازرس' : 'بررسی مدارک'} subtitle={v.req_no} submitLabel="ثبت نتیجه" disabled={!note.trim() || !resultsReady(pts, rows) || (witness && !files.length)} onClose={onClose} onSubmit={() => step(v, 'review', { results: rows, note, files }, 'ثبت بررسی مدارک')}>
      {witness && <p className="mt-warn-line">فقط وقتی پذیرفته می‌شود که دعوت در مهلت ITP بوده، تاریخ آن گذشته و گزارش آزمون سازنده پیوست باشد.</p>}
      <FileLinks files={v.attachments} /><ResultRows points={pts} value={rows} onChange={setRows} choices={['accepted', 'comments', 'rejected']} />
      <Field label="نظر مشاور" required><Area label="نظر مشاور" value={note} onChange={setNote} /></Field><Field label={witness ? 'گزارش آزمون سازنده' : 'پیوست'} required={witness}><Files projectId={d.master_project_id} files={files} onChange={setFiles} /></Field>
    </Sheet>
  )
}

function AnalyseSheet({ d, v, onClose }: { d: Dossier; v: Visit; onClose: () => void }) {
  const clean = v.result === 'accepted', bad = v.result === 'rejected'
  const [a, setA] = useState({ summary: '', findings: '', risks: '', advice: '', verdict: (clean ? 'release' : bad ? 'reinspect' : 'conditional') as Verdict }), [no, setNo] = useState(`${v.req_no}-A`), [cover, setCover] = useState<FileRef[]>([]), [refer, setRefer] = useState(false)
  const toBoss = !clean || refer || a.verdict !== 'release', nRej = v.results.filter((r) => r.result === 'rejected').length
  return (
    <Sheet title={`تحلیل گزارش ${v.report_no}`} subtitle={`${v.inspector} · ${v.agency}`} submitLabel={toBoss ? 'ثبت و ارسال به کارفرما' : 'تأیید و بستن ایستگاه'} disabled={!a.summary.trim()} onClose={onClose} onSubmit={() => step(v, 'analyse', { analysis: a, no, cover, refer }, 'ثبت تحلیل')}>
      <blockquote dir="auto">{v.report_note}</blockquote><FileLinks files={v.report_files} />
      {nRej > 0 && <p className="mt-warn-line">با ثبت تحلیل، برای {fa(nRej)} ایستگاه مردود NCR صادر می‌شود. اگر با گزارش موافق نیستید، آن را به بازرس برگردانید.</p>}
      <Field label="خلاصهٔ تحلیل" required><Area label="خلاصهٔ تحلیل" value={a.summary} onChange={(summary) => setA({ ...a, summary })} /></Field>
      <details className="qd-more"><summary>یافته‌ها، ریسک و پیشنهاد</summary><Field label="یافته‌ها"><Area label="یافته‌ها" rows={2} value={a.findings} onChange={(findings) => setA({ ...a, findings })} /></Field><Field label="ریسک"><Area label="ریسک" rows={2} value={a.risks} onChange={(risks) => setA({ ...a, risks })} /></Field><Field label="پیشنهاد"><Area label="پیشنهاد" rows={2} value={a.advice} onChange={(advice) => setA({ ...a, advice })} /></Field></details>
      <div className="fn-form-grid"><Field label="نظر مشاور" required><select aria-label="نظر مشاور" value={a.verdict} onChange={(e) => setA({ ...a, verdict: e.target.value as Verdict })}>{(Object.keys(VERDICT_FA) as Verdict[]).filter((k) => !(bad && k === 'release')).map((k) => <option key={k} value={k}>{VERDICT_FA[k].label}</option>)}</select></Field><Field label="شمارهٔ تحلیل"><input dir="ltr" value={no} onChange={(e) => setNo(e.target.value)} /></Field></div>
      <Field label="Cover Letter یا گزارش تحلیلی"><Files projectId={d.master_project_id} files={cover} onChange={setCover} /></Field>
      {clean && <label className="qd-check"><input type="checkbox" checked={refer} onChange={(e) => setRefer(e.target.checked)} /> برای تصمیم به کارفرما ارجاع شود</label>}
      <p className="im-helper">{toBoss ? 'این مورد برای تصمیم به کارفرما می‌رود.' : 'نتیجه قبول است؛ ایستگاه با تأیید شما بسته می‌شود و مرحلهٔ بعد باز می‌شود.'}</p>
    </Sheet>
  )
}

function NoteSheet({ v, move, onClose }: { v: Visit; move: 'return' | 'back' | 'decide' | 'cancel'; onClose: () => void }) {
  const [note, setNote] = useState(''), [dec, setDec] = useState<Verdict | ''>(move === 'decide' ? (v.analysis.verdict ?? '') : '')
  const need = move !== 'decide' || dec !== 'release'
  return (
    <Sheet title={`${VISIT_MOVE_FA[move]} — ${v.req_no}`} submitLabel="ثبت" danger={move === 'cancel'} disabled={(need && !note.trim()) || (move === 'decide' && !dec)} onClose={onClose} onSubmit={() => step(v, move, move === 'decide' ? { decision: dec, note } : { note }, VISIT_MOVE_FA[move])}>
      {move === 'decide' && <><blockquote dir="auto">{v.analysis.summary}</blockquote><FileLinks files={[...v.report_files, ...v.cover_files]} />
        <div className="qd-choice" role="radiogroup" aria-label="تصمیم">{(Object.keys(VERDICT_FA) as Verdict[]).filter((k) => !(v.result === 'rejected' && k === 'release')).map((k) => <button key={k} type="button" role="radio" aria-checked={dec === k} className={`t-${VERDICT_FA[k].tone}${dec === k ? ' on' : ''}`} onClick={() => setDec(k)}>{VERDICT_FA[k].label}</button>)}</div>
        <p className="im-helper">با «پذیرش» یا «پذیرش مشروط»، ایستگاه‌های قبول‌شدهٔ این گزارش می‌گذرند. ایستگاه مردود در هر حال تا بازرسی مجدد یا Waiver بسته می‌ماند.</p></>}
      <Field label={move === 'decide' ? 'شرط‌ها یا توضیح' : 'علت'} required={need}><Area label="توضیح" value={note} onChange={setNote} /></Field>
    </Sheet>
  )
}
