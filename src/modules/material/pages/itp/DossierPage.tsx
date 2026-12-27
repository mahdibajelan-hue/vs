import { useMemo, useState } from 'react'
import { AlertOctagon, ArrowRight, BookOpenCheck, Check, CircleDashed, ClipboardList, FileCheck2, History, ListChecks, Lock, LockOpen, PencilLine, ShieldAlert, Unlink, X } from 'lucide-react'
import { Chip, Section, fmtD } from '../../../finance/components/fn'
import { useAuthStore } from '../../../../store/useAuthStore'
import { act, useDossier } from '../../lib/itp/api'
import { busyPoints, canAskWith, LOOK_FA, lookOf, nextStep, RULE_FA, STEP_FA, stageLook, stagesOf, WAIVER_FA, type Dossier, type Look, type Point } from '../../lib/itp/model'
import { Area, Codes, Field, FileLinks, Files, RuleTag, Sheet, fa } from '../../components/itp/bits'
import { PlanTab } from '../../components/itp/PlanTab'
import { RequestSheet, VisitsTab } from '../../components/itp/VisitsTab'
import { RemarksTab } from '../../components/itp/RemarksTab'
import { ReleaseTab } from '../../components/itp/ReleaseTab'
import { BookTab } from '../../components/itp/BookTab'
import type { FileRef, Waiver } from '../../lib/itp/model'

export type DTab = 'stations' | 'visits' | 'remarks' | 'waivers' | 'release' | 'book' | 'plan' | 'log'
export interface TabProps { d: Dossier; reload: () => void }
const ICON: Record<Look, typeof Check> = { passed: Check, waived: Unlink, rejected: X, busy: CircleDashed, ready: LockOpen, locked: Lock, free: Check, release: FileCheck2 }

/** The live file of one piece of goods: where it stands on its ITP, what comes next, and everything that was done. */
export function DossierPage({ id, projectId, onBack }: { id: string; projectId: string; onBack: () => void }) {
  const { data: d, loading, error, reload } = useDossier(id)
  const [tab, setTab] = useState<DTab | null>(null), [edit, setEdit] = useState(false)
  if (!d) return <div className="im-card im-empty">{loading ? 'در حال خواندن پرونده…' : error || 'این پرونده پیدا نشد.'}<div style={{ marginTop: 10 }}><button className="im-btn im-btn-sm" onClick={onBack}>بازگشت به فهرست</button></div></div>
  if (d.master_project_id !== projectId) return <div className="im-card im-empty">این پرونده متعلق به پروژهٔ دیگری است.<div style={{ marginTop: 10 }}><button className="im-btn im-btn-sm" onClick={onBack}>بازگشت به فهرست</button></div></div>
  const plan = d.itps.find((i) => i.status === 'approved'), busy = busyPoints(d), next = nextStep(d)
  const cur = tab ?? (plan ? 'stations' : 'plan')
  const asked = plan?.points.filter((p) => p.rule && !p.release) ?? [], passed = asked.filter((p) => p.status === 'passed' || p.status === 'waived').length
  const openNcr = d.remarks.filter((r) => r.kind === 'ncr' && r.status !== 'closed').length, openCom = d.remarks.filter((r) => r.kind === 'comment' && r.status !== 'closed').length, openVisits = d.visits.filter((v) => !['closed', 'cancelled'].includes(v.status)).length, openWaiver = d.waivers.filter((w) => w.status === 'requested' || w.status === 'supported').length
  const TABS: [DTab, string, typeof Check, number][] = [['stations', 'ایستگاه‌ها', ListChecks, 0], ['visits', 'بازرسی‌ها', ClipboardList, openVisits], ['remarks', 'NCR و کامنت', AlertOctagon, openNcr + openCom], ['waivers', 'Waiver', ShieldAlert, openWaiver], ['release', 'Release Note', FileCheck2, d.releases.filter((r) => r.status === 'issued').length], ['book', 'Final Book', BookOpenCheck, 0], ['plan', 'ITP و ویرایش‌ها', PencilLine, d.itps.filter((i) => !['approved', 'superseded'].includes(i.status)).length], ['log', 'سوابق', History, 0]]
  const refresh = () => void reload()
  return (
    <div className="qd-page">
      <header className="qd-head">
        <button className="im-btn im-btn-sm" onClick={onBack}><ArrowRight size={14} /> پرونده‌ها</button>
        <div className="qd-title"><h2 dir="auto">{d.title}</h2><p><bdi dir="ltr">{d.code}</bdi> · سفارش <bdi dir="ltr">{d.po_number}</bdi>{d.manufacturer && ` · ${d.manufacturer}`}{d.serial && <> · سریال <bdi dir="ltr">{d.serial}</bdi></>}{d.heat_no && <> · ذوب <bdi dir="ltr">{d.heat_no}</bdi></>} · {fa(d.qty)} {d.unit}{d.status === 'cancelled' && ' · لغو شده'}</p></div>
        <dl className="qd-facts">
          <div><dt>ایستگاه</dt><dd>{plan ? `${fa(passed)} از ${fa(asked.length)}` : '—'}</dd></div>
          <div className={openNcr + openCom ? 'bad' : ''}><dt>مغایرت باز</dt><dd>{fa(openNcr + openCom)}</dd></div>
          <div><dt>ترخیص</dt><dd>{`${fa(d.released)} از ${fa(d.qty)}`}</dd></div>
          <div><dt>Final Book</dt><dd>{fa(d.percent)}٪</dd></div>
        </dl>
        {d.status === 'open' && d.sides.includes('maker') && <button className="im-btn im-btn-sm" onClick={() => setEdit(true)}>اصلاح شناسنامه</button>}
      </header>
      <button type="button" className={`qd-next t-${next.tone}`} onClick={() => setTab(next.tab)}><b>{next.tone === 'good' ? 'وضعیت' : 'کار بعدی'}</b><span>{next.text}</span>{next.who && <em>نوبت {next.who}</em>}</button>
      {plan && <Line points={plan.points} busy={busy} onPick={() => setTab('stations')} />}
      <div className="qd-tabs no-print" role="tablist" aria-label="بخش‌های پرونده">{TABS.map(([k, l, I, n]) => <button key={k} role="tab" aria-selected={cur === k} className={cur === k ? 'on' : ''} onClick={() => setTab(k)}><I size={14} aria-hidden />{l}{n > 0 && <i>{fa(n)}</i>}</button>)}</div>
      {cur === 'stations' && (plan ? <Stations d={d} points={plan.points} busy={busy} reload={refresh} onVisits={() => setTab('visits')} /> : <div className="im-card im-empty">تا ITP این کالا تصویب نشود، ایستگاه‌ها باز نمی‌شوند.<div style={{ marginTop: 10 }}><button className="im-btn im-btn-primary im-btn-sm" onClick={() => setTab('plan')}>رفتن به ITP</button></div></div>)}
      {cur === 'visits' && <VisitsTab d={d} reload={refresh} />}
      {cur === 'remarks' && <RemarksTab d={d} reload={refresh} />}
      {cur === 'waivers' && <Waivers d={d} reload={refresh} />}
      {cur === 'release' && <ReleaseTab d={d} reload={refresh} onTab={setTab} />}
      {cur === 'book' && <BookTab d={d} reload={refresh} />}
      {cur === 'plan' && <PlanTab d={d} reload={refresh} />}
      {cur === 'log' && <Section title="سوابق پرونده" hint="هیچ سطری از این فهرست تغییر نمی‌کند یا حذف نمی‌شود." flush><ol className="qd-log">{d.log.map((l, i) => <li key={i}><time>{fmtD(l.at.slice(0, 10))} <bdi dir="ltr">{new Date(l.at).toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Tehran' })}</bdi></time><b>{STEP_FA[l.step] ?? l.step}</b>{l.item_no && <span>ایستگاه <bdi dir="ltr">{l.item_no}</bdi></span>}<span>{l.name || 'سامانه'}</span>{l.note && <p dir="auto">{l.note}</p>}</li>)}</ol></Section>}
      {edit && <EditSheet d={d} onClose={() => { setEdit(false); refresh() }} onGone={onBack} />}
    </div>
  )
}

/** the stages of making as one line, with the gate each stands behind */
function Line({ points, busy, onPick }: { points: Point[]; busy: Set<string>; onPick: () => void }) {
  return (
    <ol className="qd-line" aria-label="مرحله‌های ساخت">
      {stagesOf(points).map((s) => { const l = stageLook(s.points, busy), I = ICON[l], hold = s.points.some((p) => p.rule === 'H' && !p.release); return (
        <li key={s.stage} className={`l-${l}${hold ? ' hold' : ''}`}><button type="button" onClick={() => { onPick(); setTimeout(() => document.getElementById(`qd-st-${s.stage}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 60) }} title={`${s.title}: ${LOOK_FA[l]}`}><span className="dot"><I size={14} aria-hidden /></span><b dir="ltr">{s.stage}</b><span className="t" dir="auto">{s.title}</span></button></li>
      ) })}
    </ol>
  )
}

function Stations({ d, points, busy, reload, onVisits }: TabProps & { points: Point[]; busy: Set<string>; onVisits: () => void }) {
  const contractor = d.sides.includes('contractor') && d.status === 'open' && !d.book_locked
  const [picked, setPicked] = useState<string[]>([]), [open, setOpen] = useState<string | null>(null), [ask, setAsk] = useState(false), [waive, setWaive] = useState<Point | null>(null)
  const chosen = points.filter((p) => picked.includes(p.id))
  // taking one out takes out what stood on it
  const toggle = (p: Point) => setPicked((ids) => {
    if (!ids.includes(p.id)) return [...ids, p.id]
    let left = points.filter((x) => ids.includes(x.id) && x.id !== p.id)
    for (;;) { const ok = left.filter((x) => canAskWith(x, left, points, busy)); if (ok.length === left.length) return ok.map((x) => x.id); left = ok }
  })
  return (
    <>
      <div className="qd-stations">
        {stagesOf(points).map((s) => { const l = stageLook(s.points, busy); return (
          <section key={s.stage} id={`qd-st-${s.stage}`} className={`l-${l}`}>
            <h3><b dir="ltr">{s.stage}</b><span dir="auto">{s.title}</span><small>{LOOK_FA[l]}</small></h3>
            <ul>{s.points.map((p) => { const k = lookOf(p, busy), I = ICON[k], can = contractor && canAskWith(p, chosen, points, busy), isOpen = open === p.id; return (
              <li key={p.id} className={`l-${k}${picked.includes(p.id) ? ' sel' : ''}`}>
                <div className="row">
                  {contractor && (can || picked.includes(p.id) ? <input type="checkbox" checked={picked.includes(p.id)} onChange={() => toggle(p)} aria-label={`انتخاب ایستگاه ${p.no} برای درخواست`} /> : <span className="gap" />)}
                  <span className="ic" title={LOOK_FA[k]}><I size={14} aria-hidden /></span>
                  <button type="button" className="nm" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : p.id)}><b dir="ltr">{p.no}</b><span dir="auto">{p.title}</span></button>
                  <RuleTag rule={p.release ? '' : p.rule} /><Codes m={p.m} c={p.c} t={p.t} />
                  <span className="st">{k === 'locked' ? <>پشت ایستگاه <bdi dir="ltr">{p.blockers.slice(0, 3).join('، ')}</bdi>{p.blockers.length > 3 && ` و ${fa(p.blockers.length - 3)} مورد دیگر`}</> : k === 'passed' || k === 'waived' ? `${LOOK_FA[k]} · ${fmtD(p.done_at?.slice(0, 10))}` : k === 'busy' ? <button type="button" className="mt-linkbtn" onClick={onVisits}>{LOOK_FA[k]}</button> : LOOK_FA[k]}</span>
                </div>
                {isOpen && <div className="more"><dl>{([['معیار پذیرش', p.criteria], ['مدرک مرجع', p.reference], ['دستورالعمل', p.procedure], ['میزان بازرسی', p.frequency], ['ملاحظات', p.remarks], ['مدارک لازم همراه درخواست', p.papers.join('، ')]] as [string, string][]).filter(([, v]) => v).map(([t, v]) => <div key={t}><dt>{t}</dt><dd dir="auto">{v}</dd></div>)}<div><dt>قاعدهٔ عبور</dt><dd>{p.release ? 'با تأیید Release Note بسته می‌شود' : `${RULE_FA[p.rule].name}: ${RULE_FA[p.rule].what}`}</dd></div></dl>
                  {contractor && (k === 'ready' || k === 'rejected') && !p.blockers.length && <button type="button" className="im-btn im-btn-sm" onClick={() => setWaive(p)}><ShieldAlert size={13} /> درخواست عبور بدون این بازرسی (Waiver)</button>}</div>}
              </li>
            ) })}</ul>
          </section>
        ) })}
      </div>
      {contractor && <div className={`qd-bar${chosen.length ? ' on' : ''}`} role="status">{chosen.length ? <><span>{fa(chosen.length)} ایستگاه: <bdi dir="ltr">{chosen.map((p) => p.no).join('، ')}</bdi></span><button className="im-btn im-btn-sm" onClick={() => setPicked([])}>برداشتن انتخاب</button><button className="im-btn im-btn-primary im-btn-sm" onClick={() => setAsk(true)}>درخواست بازرسی</button></> : <span>ایستگاه‌های آماده را تیک بزنید. با انتخاب یک ایستگاه، ایستگاه بعدی هم در همان درخواست قابل انتخاب می‌شود.</span>}</div>}
      {ask && <RequestSheet d={d} points={chosen} onClose={() => { setAsk(false); setPicked([]); reload() }} />}
      {waive && <WaiverSheet d={d} p={waive} onClose={() => { setWaive(null); reload() }} />}
    </>
  )
}

function WaiverSheet({ d, p, onClose }: { d: Dossier; p: Point; onClose: () => void }) {
  const [reason, setReason] = useState(''), [files, setFiles] = useState<FileRef[]>([])
  return (
    <Sheet title={`درخواست عبور از ایستگاه ${p.no}`} subtitle={<span dir="auto">{p.title}</span>} submitLabel="ارسال به مشاور" disabled={reason.trim().length < 20 || !files.length} onClose={onClose} onSubmit={() => act('mtl_waiver_request', { p_point: p.id, p: { reason, files } }, 'درخواست Waiver')}>
      <p className="mt-warn-line">عبور فقط پس از موافقت مشاور و سپس مدیر پروژهٔ کارفرما ممکن است. هر دو با رمز یک‌بارمصرف امضا می‌کنند و همهٔ سوابق در Final Book می‌ماند.</p>
      <Field label="دلیل عبور بدون بازرسی" required hint={reason.trim().length < 20 ? `دست‌کم ۲۰ نویسه؛ ${fa(Math.max(0, 20 - reason.trim().length))} نویسهٔ دیگر` : undefined}><Area label="دلیل" rows={4} value={reason} onChange={setReason} /></Field>
      <Field label="مدارک پشتیبان" required><Files projectId={d.master_project_id} files={files} onChange={setFiles} /></Field>
    </Sheet>
  )
}

function Waivers({ d, reload }: TabProps) {
  const [sign, setSign] = useState<Waiver | null>(null), uid = useAuthStore((s) => s.profile?.id)
  const mine = (w: Waiver) => w.requested_by !== uid && ((w.status === 'requested' && d.sides.includes('consultant')) || (w.status === 'supported' && d.sides.includes('manager')))
  return (
    <Section title="عبور از ایستگاه بدون بازرسی (Waiver)" hint="هر دو تأیید لازم است: مشاور و سپس مدیر پروژهٔ کارفرما. درخواست را پیمانکار از داخل همان ایستگاه ثبت می‌کند.">
      {!d.waivers.length && <p className="im-helper">برای این کالا Waiver درخواست نشده است.</p>}
      <div className="qd-cards">{d.waivers.map((w) => (
        <article key={w.id}><header><b>ایستگاه <bdi dir="ltr">{w.item_no}</bdi> <span dir="auto">{w.point_title}</span></b><Chip tone={WAIVER_FA[w.status].tone}>{WAIVER_FA[w.status].label}</Chip></header>
          <p dir="auto">{w.reason}</p><p className="im-helper">{w.requested_name} · {fmtD(w.requested_at.slice(0, 10))}</p><FileLinks files={w.files} />
          <ol className="qd-signs"><li className={w.consultant_ok == null ? '' : w.consultant_ok ? 'ok' : 'no'}><b>مشاور</b>{w.consultant_at ? <><span>{w.consultant_ok ? 'موافق' : 'مخالف'} · {w.consultant_name} · {fmtD(w.consultant_at.slice(0, 10))}</span><p dir="auto">{w.consultant_note}</p>{w.handling && <small>مغایرت باز: {w.handling === 'keep' ? 'باز می‌ماند و باید رفع شود' : 'با انحراف پذیرفته می‌شود'}</small>}</> : <span>هنوز نظر نداده است</span>}</li><li className={w.manager_ok == null ? '' : w.manager_ok ? 'ok' : 'no'}><b>مدیر پروژهٔ کارفرما</b>{w.manager_at ? <><span>{w.manager_ok ? 'موافق' : 'مخالف'} · {w.manager_name} · {fmtD(w.manager_at.slice(0, 10))}</span><p dir="auto">{w.manager_note}</p></> : <span>{w.status === 'refused' ? '—' : 'پس از نظر مشاور'}</span>}</li></ol>
          <footer>{mine(w) && <button className="im-btn im-btn-primary im-btn-sm" onClick={() => setSign(w)}>{w.status === 'requested' ? 'نظر مشاور' : 'تصمیم نهایی'}</button>}{w.requested_by === uid && (w.status === 'requested' || w.status === 'supported') && <button className="im-btn im-btn-sm" onClick={async () => { if (window.confirm('درخواست پس گرفته شود؟') && await act('mtl_waiver_cancel', { p_id: w.id }, 'پس‌گرفتن Waiver')) reload() }}>پس‌گرفتن درخواست</button>}</footer>
        </article>
      ))}</div>
      {sign && <WaiverSign d={d} w={sign} onClose={() => { setSign(null); reload() }} />}
    </Section>
  )
}
function WaiverSign({ d, w, onClose }: { d: Dossier; w: Waiver; onClose: () => void }) {
  const [ok, setOk] = useState<boolean | null>(null), [note, setNote] = useState(''), [handling, setHandling] = useState('')
  const open = d.remarks.filter((r) => r.point_id === w.point_id && r.status !== 'closed'), first = w.status === 'requested', need = first && ok && open.length > 0
  return (
    <Sheet signed title={first ? 'نظر مشاور دربارهٔ Waiver' : 'تصمیم مدیر پروژهٔ کارفرما'} subtitle={<>ایستگاه <bdi dir="ltr">{w.item_no}</bdi> <span dir="auto">{w.point_title}</span></>} submitLabel={ok === false ? 'ثبت مخالفت' : 'امضا و تأیید'} danger={ok === false} disabled={ok == null || !note.trim() || (!!need && !handling)} onClose={onClose} onSubmit={() => act('mtl_waiver_sign', { p_id: w.id, p: { ok, note, handling } }, 'امضای Waiver')}>
      <blockquote dir="auto">{w.reason}</blockquote><FileLinks files={w.files} />
      {!first && <p className="im-helper">نظر مشاور ({w.consultant_name}): <span dir="auto">{w.consultant_note}</span></p>}
      <div className="im-seg" role="radiogroup" aria-label="نظر"><button type="button" role="radio" aria-checked={ok === true} className={ok === true ? 'on' : ''} onClick={() => setOk(true)}>موافقم</button><button type="button" role="radio" aria-checked={ok === false} className={ok === false ? 'on' : ''} onClick={() => setOk(false)}>مخالفم</button></div>
      {need && <Field label={`این ایستگاه ${fa(open.length)} مغایرت باز دارد؛ با آن چه شود؟`} required><select value={handling} onChange={(e) => setHandling(e.target.value)} aria-label="رسیدگی به مغایرت"><option value="">انتخاب کنید</option><option value="keep">باز بماند و پیمانکار آن را رفع کند (جلوی ترخیص را می‌گیرد)</option><option value="accept_deviation">با انحراف پذیرفته و بسته شود</option></select></Field>}
      <Field label="شرط‌ها یا دلیل" required><Area label="شرط‌ها یا دلیل" value={note} onChange={setNote} /></Field>
    </Sheet>
  )
}

function EditSheet({ d, onClose, onGone }: { d: Dossier; onClose: () => void; onGone: () => void }) {
  const [f, setF] = useState({ title: d.title, manufacturer: d.manufacturer, heat_no: d.heat_no, place: d.place }), [by, setBy] = useState<string>(d.arranger ?? ''), [why, setWhy] = useState<string | null>(null)
  const clean = useMemo(() => !d.visits.some((v) => v.status !== 'cancelled') && !d.waivers.length && !d.remarks.length, [d])
  return (
    <Sheet title="شناسنامهٔ کالا" submitLabel={why == null ? 'ذخیره' : 'لغو پرونده'} danger={why != null} disabled={why == null ? !f.title.trim() || d.book_locked : !why.trim()} onClose={onClose} onSubmit={async () => { if (why == null) return (await act('mtl_dossier_edit', { p_id: d.id, p: f }, 'اصلاح شناسنامه')) && (by === (d.arranger ?? '') || act('mtl_tpi_dossier', { p_id: d.id, p_arranger: by }, 'مسئول گرفتن بازرس')); const ok = await act('mtl_dossier_cancel', { p_id: d.id, p_reason: why }, 'لغو پرونده'); if (ok) onGone(); return ok }}>
      {why == null ? <div className="fn-form-grid"><Field label="عنوان کالا" required span><input dir="auto" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field><Field label="سازنده"><input dir="auto" value={f.manufacturer} onChange={(e) => setF({ ...f, manufacturer: e.target.value })} /></Field><Field label="محل ساخت"><input dir="auto" value={f.place} onChange={(e) => setF({ ...f, place: e.target.value })} /></Field><Field label="شمارهٔ ذوب یا بچ"><input dir="ltr" value={f.heat_no} onChange={(e) => setF({ ...f, heat_no: e.target.value })} /></Field>{(d.sides.includes('consultant') || d.sides.includes('employer')) && <Field label="بازرس شخص ثالث این کالا را چه کسی می‌گیرد؟" span hint="برای کالاهایی که با قاعدهٔ پروژه فرق دارند. درخواست‌هایی که بازرس آن‌ها تعیین شده تغییر نمی‌کند."><select value={by} onChange={(e) => setBy(e.target.value)}><option value="">طبق تنظیم پروژه</option><option value="contractor">پیمانکار می‌گیرد و هزینه را می‌پردازد</option><option value="consultant">مشاور می‌گیرد</option></select></Field>}</div>
        : <Field label="دلیل لغو پرونده" required hint="سابقهٔ پرونده می‌ماند، ولی کالا دیگر با ITP این پرونده کنترل نمی‌شود."><Area label="دلیل لغو" value={why} onChange={setWhy} /></Field>}
      {d.sides.includes('consultant') && clean && why == null && <button type="button" className="im-btn im-btn-sm qd-danger-ghost" onClick={() => setWhy('')}>این پرونده اشتباهی تشکیل شده است…</button>}
    </Sheet>
  )
}
