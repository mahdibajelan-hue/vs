import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { AlertTriangle, ArrowLeftRight, Check, GitCommitHorizontal, Settings2, Sparkles, X } from 'lucide-react'
import { fa } from './common'
import { KmInput } from './KmInput'
import { LineStrip, thicknessColors } from './LineStrip'
import { SectionRail } from './SectionRail'
import { chainText } from '../lib/chainage'
import { fitupRows, moveSectionEnd, wallStep, type SectionPlan, type SectionView, type Slot } from '../lib/sections'

const slotId = (s: Slot) => `${s.before.key}|${s.after.key}`

/**
 * «سرجوش‌گذاری روی خط» — the fit-up record's picker. The strung pipes of a section lie in chainage order; between two
 * neighbours is the place of a joint. Joints already made carry their number and their state (welded · radiography ·
 * coating); a free place is picked with a tap; the guide marks where the fit-up front stands. Section ends are left
 * open for the radiography crawler. Picking gives each joint its section and the section's next joint number, and
 * the fit-up rows get the two pipes and the facts of the pipe after the joint from the register.
 */
export function SectionBoard({ sections, plan, joints, canPlan, onPlan, onAdd, onClose, inline, onBounds, openSec }: {
  /** the section to open on, when one was asked for */ openSec?: number
  sections: SectionView[]; plan: SectionPlan; joints: { sec: string; no: string }[]
  canPlan: boolean; onPlan: (p: SectionPlan) => Promise<boolean>; onAdd: (rows: Record<string, unknown>[]) => void; onClose?: () => void
  /** drawn inside a page (the line workbench) instead of over it */ inline?: boolean
  /** moves a section's end by a few pipes (the line workbench, with the right to configure the project) */ onBounds?: (p: SectionPlan) => Promise<boolean>
}) {
  const thkColor = useMemo(() => thicknessColors(sections.flatMap((s) => s.pipes.map((p) => p.thkIn))), [sections])
  // open on the section where the fit-up front stands: the first with a suggested free place after joints already made
  const start = useMemo(() => (sections.find((s) => s.stats.fitted > 0 && s.slots.some((x) => x.kind === 'free')) ?? sections.find((s) => s.slots.some((x) => x.kind === 'free')) ?? sections[0])?.sec ?? 0, [sections])
  const [cur, setCur] = useState(openSec != null && sections.some((s) => s.sec === openSec) ? openSec : start)
  const [sel, setSel] = useState<Slot[]>([])
  const [quick, setQuick] = useState(10)
  const [planOpen, setPlanOpen] = useState(false)
  const [draft, setDraft] = useState<SectionPlan>(plan)
  const [busy, setBusy] = useState(false)
  // ASME B31.8 App. I-1.2: picked joints whose two walls differ by more than 3/32 in wait for the user's acceptance
  const [warn, setWarn] = useState(false)
  const [accept, setAccept] = useState(false)
  // the joint place whose thickness warning was opened by a click on its mark
  const [tip, setTip] = useState<Slot | null>(null)
  const [resize, setResize] = useState<{ dir: 1 | -1; n: number } | null>(null)
  const steps = useMemo(() => sel.map((s) => ({ s, w: wallStep(s.before, s.after) })).filter((x) => x.w?.over), [sel])
  const add = () => { if (steps.length && !warn) { setAccept(false); setWarn(true); return } onAdd(preview); setSel([]); setWarn(false) }
  const v = sections.find((s) => s.sec === cur) ?? sections[0]
  const preview = useMemo(() => fitupRows(sel, joints), [sel, joints])
  const noOf = useMemo(() => new Map(preview.map((r) => [`${r.pipeNo2}|${r.pipeNo}`.toUpperCase(), String(r.jointNo)])), [preview])
  const strip = useRef<HTMLDivElement>(null)
  // bring the guide's suggestion into view when a section opens
  useEffect(() => { const el = strip.current?.querySelector('.sb-slot.sug, .sb-slot.free'); el?.scrollIntoView({ block: 'nearest', inline: 'center' }) }, [cur])

  const isSel = (s: Slot) => sel.some((x) => slotId(x) === slotId(s))
  const toggle = (s: Slot) => setSel((a) => (a.some((x) => slotId(x) === slotId(s)) ? a.filter((x) => slotId(x) !== slotId(s)) : [...a, s]))
  // the next joints along the line from the guide's suggestion, skipping what is already picked
  const pickNext = (n: number) => {
    if (!v) return
    const free = v.slots.filter((s) => s.kind === 'free' && !isSel(s))
    const from = Math.max(0, free.findIndex((s) => s.suggested))
    setSel((a) => [...a, ...free.slice(from, from + n), ...(free.slice(from, from + n).length < n ? free.slice(0, Math.max(0, from)).slice(0, n - free.slice(from, from + n).length) : [])])
  }
  const savePlan = async () => { setBusy(true); const ok = await onPlan(draft); setBusy(false); if (ok) { setPlanOpen(false); setSel([]) } }
  const pending = v ? v.slots.filter((s) => s.kind === 'free').length : 0

  return (
    <Shell inline={inline} onClose={onClose}>
        <header className="py-head">
          <span className="py-ico sb-ico" aria-hidden><GitCommitHorizontal size={20} /></span>
          <div style={{ minWidth: 0 }}>
            <div className="im-modal-title">سرجوش‌گذاری روی خط</div>
            <p className="im-helper" style={{ margin: 0 }}>سکشن‌های {fa(plan.lengthM)} متری از کیلومتر {chainText(plan.startKm)} · دو سر هر سکشن برای کرالر رادیوگرافی باز می‌ماند</p>
          </div>
          {canPlan && <button type="button" className="im-btn im-btn-sm" onClick={() => { setDraft(plan); setPlanOpen((o) => !o) }} aria-expanded={planOpen}><Settings2 size={14} /> سکشن‌بندی</button>}
          {onClose && !inline && <button type="button" className="im-modal-close" onClick={onClose} aria-label="بستن"><X size={16} /></button>}
        </header>

        {planOpen && (
          <div className="sb-plan">
            <label><span>کیلومتر شروع سکشن ۱</span><KmInput value={draft.startKm} onValue={(n) => setDraft({ ...draft, startKm: n ?? 0 })} label="کیلومتر شروع سکشن ۱" /></label>
            <label><span>طول هر سکشن (متر)</span><input type="number" min={100} step={50} value={draft.lengthM} onChange={(e) => setDraft({ ...draft, lengthM: Math.max(100, Number(e.target.value) || 1000) })} /></label>
            <label><span>حداکثر سرجوش هر سکشن</span><input type="number" min={10} value={draft.maxJoints} onChange={(e) => setDraft({ ...draft, maxJoints: Math.max(10, Number(e.target.value) || 100) })} /></label>
            <button type="button" className="im-btn im-btn-primary im-btn-sm" disabled={busy} onClick={() => void savePlan()}>ذخیرهٔ سکشن‌بندی پروژه</button>
            <small className="im-helper">شمارهٔ سکشن هر لوله از کیلومتر ریسهٔ آن به دست می‌آید؛ سرجوش‌هایی که قبلاً ثبت شده‌اند شمارهٔ خود را نگه می‌دارند.</small>
          </div>
        )}

        {sections.length === 0 ? <p className="py-empty">هنوز لوله‌ای با کیلومتر ریسه ثبت نشده است؛ ابتدا گزارش ریسه (با محل ریسه) ثبت شود.</p> : <>
          <SectionRail sections={sections} cur={v?.sec ?? cur} onPick={setCur} card={(s) => { const pct = s.stats.slots ? s.stats.fitted / s.stats.slots : 0; const mine = sel.filter((x) => x.sec === s.sec).length; return (
              <button key={s.sec} type="button" className={`sb-sec${s.sec === cur ? ' on' : ''}${s.stats.cleared ? ' ready' : ''}`} aria-pressed={s.sec === cur} onClick={() => setCur(s.sec)}>
                <b>سکشن {fa(s.sec)}</b>
                <small dir="ltr">{chainText(s.fromKm)} – {chainText(s.toKm)}</small>
                <span className="sb-bar" aria-hidden><i style={{ width: `${Math.round(pct * 100)}%` }} /></span>
                <small>{s.stats.cleared ? 'آمادهٔ لوله‌گذاری' : `${fa(s.stats.fitted)} از ${fa(s.stats.slots)} سرجوش`}{mine ? ` · +${fa(mine)}` : ''}</small>
              </button>
            ) }} />

          {v && <>
            <div className="sb-stats">
              <span><b>{fa(v.pipes.length)}</b> لولهٔ ریسه‌شده</span>
              <span className="st fit"><i />فیت‌آپ <b>{fa(v.stats.fitted)}/{fa(v.stats.slots)}</b></span>
              <span className="st weld"><i />جوش <b>{fa(v.stats.welded)}</b></span>
              <span className="st rt"><i />رادیوگرافی قبول <b>{fa(v.stats.rtOk)}</b></span>
              <span className="st coat"><i />عایق سرجوش <b>{fa(v.stats.coated)}</b></span>
              {v.stats.cleared ? <span className="sb-ready"><Check size={13} /> همهٔ عملیات انجام و صورتجلسه‌ها تأیید شده — آمادهٔ لوله‌گذاری</span>
                : v.stats.ready && <span className="sb-warn">عملیات کامل است؛ {fa(v.stats.unsigned.length)} صورتجلسه هنوز تأیید نشده</span>}
              {v.stats.fitted + sel.filter((x) => x.sec === v.sec).length > plan.maxJoints && <span className="sb-warn">بیش از {fa(plan.maxJoints)} سرجوش در این سکشن</span>}
              {onBounds && <button type="button" className="im-btn im-btn-sm sb-resize-btn" aria-expanded={!!resize} onClick={() => setResize(resize ? null : { dir: 1, n: 2 })}><ArrowLeftRight size={13} /> تغییر طول سکشن</button>}
            </div>

            {resize && onBounds && (() => {
              const r = moveSectionEnd(plan, sections, v.sec, resize.dir * resize.n)
              return (
                <div className="sb-resize" role="group" aria-label={`تغییر طول سکشن ${v.sec}`}>
                  <span className="lw-res" role="radiogroup" aria-label="جهت">
                    <button type="button" role="radio" aria-checked={resize.dir === 1} className={resize.dir === 1 ? 'on acc' : ''} onClick={() => setResize({ ...resize, dir: 1 })}>بلندتر: لوله از سکشن {fa(v.sec + 1)} بیاید</button>
                    <button type="button" role="radio" aria-checked={resize.dir === -1} className={resize.dir === -1 ? 'on rej' : ''} onClick={() => setResize({ ...resize, dir: -1 })}>کوتاه‌تر: لوله به سکشن {fa(v.sec + 1)} برود</button>
                  </span>
                  <label className="sb-resize-n"><span>تعداد شاخه</span><input type="number" min={1} max={20} value={resize.n} onChange={(e) => setResize({ ...resize, n: Math.max(1, Math.min(20, Number(e.target.value) || 1)) })} /></label>
                  {'error' in r ? <p className="sb-warn" style={{ margin: 0 }}>{r.error}</p> : <>
                    <p className="sb-resize-note">لوله‌های <bdi dir="ltr">{r.moved.map((p) => p.raw).join('، ')}</bdi> {resize.dir === 1 ? `از سکشن ${fa(v.sec + 1)} به سکشن ${fa(v.sec)}` : `از سکشن ${fa(v.sec)} به سکشن ${fa(v.sec + 1)}`} می‌روند؛
                      انتهای سکشن {fa(v.sec)} (محل تای‌این) می‌شود کیلومتر <bdi dir="ltr">{chainText(r.plan.bounds![String(v.sec)])}</bdi>.
                      {r.recorded.length > 0 && <b className="sb-warn"> {fa(r.recorded.length)} سرجوش ثبت‌شده (<bdi dir="ltr">{r.recorded.map((j) => j.no).join('، ')}</bdi>) در این بازه هست و سکشنش عوض می‌شود؛ این جابه‌جایی ممکن نیست — تعداد کمتری انتخاب کنید.</b>}</p>
                    <span className="sb-wbtn">
                      <button type="button" className="im-btn im-btn-sm" onClick={() => setResize(null)}>انصراف</button>
                      <button type="button" className="im-btn im-btn-primary im-btn-sm" disabled={busy || r.recorded.length > 0} onClick={async () => { setBusy(true); const ok = await onBounds(r.plan); setBusy(false); if (ok) { setResize(null); setSel([]) } }}><Check size={14} /> ثبت طول جدید سکشن</button>
                    </span>
                  </>}
                </div>
              ) })()}
            <div className="sb-tools">
              <span className="py-q"><span>انتخاب</span><input type="number" min={1} max={100} value={quick} onChange={(e) => setQuick(Math.max(1, Math.min(100, Number(e.target.value) || 1)))} aria-label="تعداد سرجوش برای انتخاب سریع" />
                <button type="button" className="im-btn im-btn-sm" disabled={!pending} onClick={() => pickNext(quick)}><Sparkles size={13} /> سرجوش بعدی از جبههٔ کار</button></span>
              {sel.length > 0 && <button type="button" className="im-btn im-btn-sm" onClick={() => setSel([])}>پاک کردن انتخاب</button>}
              <span className="sb-legend" aria-hidden><i className="k-done" />ثبت‌شده <i className="k-mine" />در این گزارش <i className="k-sel" />انتخاب شما <i className="k-free" />آزاد</span>
            </div>

            {v.pipes.length === 0 && <p className="lw-secempty">در سکشن {fa(v.sec)} (کیلومتر <span dir="ltr">{chainText(v.fromKm)} – {chainText(v.toKm)}</span>) هنوز لوله‌ای ریسه نشده است.</p>}
            {v.pipes.length > 0 && <LineStrip ref={strip} view={v} colors={thkColor} label={`لوله‌ها و سرجوش‌های سکشن ${v.sec} به ترتیب کیلومتر`} slot={(s) => s.kind === 'done' || s.kind === 'mine' ? (
                <span className={`sb-slot ${s.kind}`} title={`سرجوش ${s.joint!.no} (سکشن ${s.joint!.sec}) · ${s.before.raw} ← ${s.after.raw}${s.joint!.welded ? ' · جوش‌شده' : ''}${s.joint!.rtOk ? ' · رادیوگرافی قبول' : s.joint!.rtRep ? ' · نیاز به تعمیر' : ''}${s.joint!.coated ? ' · عایق‌شده' : ''}`}>
                  <span className="sb-dot"><Check size={12} strokeWidth={3} /></span><small>{s.joint!.no}</small>
                  <span className="sb-steps" aria-hidden><i className={s.joint!.welded ? 'on' : ''} /><i className={s.joint!.rtOk ? 'on' : s.joint!.rtRep ? (s.joint!.repaired ? 'fix' : 'bad') : ''} /><i className={s.joint!.coated ? 'on' : ''} /></span>
                </span>)
              : s.kind === 'blocked' ? <span className="sb-slot blocked" title={s.why}><span className="sb-dot">!</span></span>
              : (() => { const w = wallStep(s.before, s.after); return <span className="sb-wwrap">
                {w?.over && <button type="button" className={`sb-wt${tip && slotId(tip) === slotId(s) ? ' on' : ''}`} aria-label={`اختلاف ضخامت بیش از حد مجاز بین ${s.before.raw} و ${s.after.raw} — توضیح`} aria-expanded={!!tip && slotId(tip) === slotId(s)}
                  onClick={() => setTip((t) => (t && slotId(t) === slotId(s) ? null : s))}><AlertTriangle size={10} strokeWidth={2.6} /></button>}
                <button type="button" className={`sb-slot free${s.suggested ? ' sug' : ''}${isSel(s) ? ' sel' : ''}${w?.over ? ' wstep' : ''}`} aria-pressed={isSel(s)} onClick={() => toggle(s)}
                  title={`سرجوش بین ${s.before.raw} و ${s.after.raw} · km ${chainText(s.km)}${s.suggested ? ' · پیشنهاد سامانه: ادامهٔ جبههٔ فیت‌آپ' : ''}`}>
                  <span className="sb-dot">{isSel(s) ? <Check size={12} strokeWidth={3} /> : '+'}</span>
                  <small>{isSel(s) ? noOf.get(`${s.before.raw}|${s.after.raw}`.toUpperCase()) : s.suggested ? 'پیشنهاد' : ''}</small>
                </button></span> })()} />}
            {tip && (() => { const w = wallStep(tip.before, tip.after); return w?.over ? (
              <div className="sb-wtip" role="note">
                <header><AlertTriangle size={16} aria-hidden /><b>اختلاف ضخامت بیش از حد مجاز</b><button type="button" className="im-modal-close" onClick={() => setTip(null)} aria-label="بستن"><X size={14} /></button></header>
                <WallTable rows={[{ key: slotId(tip), no: '', s: tip, w }]} />
                <WallRule />
              </div>) : null })()}
          </>}
        </>}

        {warn && steps.length > 0 && (
          <div className="sb-wwarn" role="alertdialog" aria-label="اختلاف ضخامت بیش از حد مجاز">
            <header><AlertTriangle size={18} aria-hidden /><b>اختلاف ضخامت دو سر لوله بیش از حد مجاز</b></header>
            <WallRule />
            <WallTable rows={steps.map(({ s, w }) => ({ key: slotId(s), no: noOf.get(`${s.before.raw}|${s.after.raw}`.toUpperCase()) ?? '', s, w: w! }))} />
            <p>یادداشت این موضوع در ستون <bdi dir="ltr">REMARK</bdi> صورتجلسهٔ فیت‌آپ می‌نشیند.</p>
            <label className="sb-wacc"><input type="checkbox" checked={accept} onChange={(e) => setAccept(e.target.checked)} /> <span>مسئولیت ادامهٔ کار را می‌پذیرم؛ لبه‌سازی طبق <bdi dir="ltr">Fig. I-5</bdi> انجام می‌شود.</span></label>
            <div className="sb-wbtn">
              <button type="button" className="im-btn im-btn-sm" onClick={() => setWarn(false)}>بازگشت</button>
              {steps.length < sel.length && <button type="button" className="im-btn im-btn-sm" onClick={() => { setSel((a) => a.filter((x) => !steps.some((t) => t.s.before.key === x.before.key))); setWarn(false) }}>کنار گذاشتن این {fa(steps.length)} سرجوش</button>}
              <button type="button" className="im-btn im-btn-primary im-btn-sm" disabled={!accept} onClick={add}><Check size={14} /> ثبت با قبول مسئولیت</button>
            </div>
          </div>
        )}
        <footer className="py-foot">
          <div className="sb-picked">
            {preview.length === 0 ? <span className="im-helper" style={{ margin: 0 }}>روی دایره‌های «+» بین لوله‌ها بزنید؛ سامانه شمارهٔ سکشن و سرجوش را می‌دهد.</span>
              : preview.slice(0, 6).map((r) => <span key={String(r.jointNo) + r.sec} className="sb-chip"><b>{String(r.jointNo)}</b><small>سکشن {fa(Number(r.sec))} · {String(r.pipeNo2)} ← {String(r.pipeNo)}</small></span>)}
            {preview.length > 6 && <span className="im-helper" style={{ margin: 0 }}>و {fa(preview.length - 6)} سرجوش دیگر</span>}
          </div>
          <button type="button" className="im-btn im-btn-primary" disabled={!preview.length} onClick={add}><Check size={15} /> {inline ? `ثبت ${fa(preview.length)} سرجوش در صورتجلسهٔ فیت‌آپ` : `افزودن ${fa(preview.length)} سرجوش به گزارش`}</button>
        </footer>
    </Shell>
  )
}

/** the board over the page (a record being written) or in it (the line workbench) */
function Shell({ inline, onClose, children }: { inline?: boolean; onClose?: () => void; children: ReactNode }) {
  if (inline) return <section className="im-card py-modal sb-modal sb-inline" aria-label="سرجوش‌گذاری روی خط">{children}</section>
  return (
    <div className="im-overlay" onClick={(e) => { if (e.target === e.currentTarget) onClose?.() }}>
      <div className="im-modal py-modal sb-modal" role="dialog" aria-modal="true" aria-label="سرجوش‌گذاری روی خط">{children}</div>
    </div>
  )
}

/** ASME B31.8 App. I-1.2 in plain Persian, the English names of the code kept whole */
function WallRule() {
  return (
    <div className="sb-wrule">
      <p>طبق استاندارد <bdi dir="ltr">ASME B31.8</bdi>، پیوست اجباری <bdi dir="ltr">I</bdi> (<bdi dir="ltr">End Preparations for Buttwelding</bdi>)، بند <bdi dir="ltr">I-1.2</bdi> (<bdi dir="ltr">Unequal Internal Diameters</bdi>):
        حداکثر اختلاف ضخامت دو سر لوله‌هایی که به هم جوش می‌شوند <b><bdi dir="ltr">3/32″ = 2.38 mm</bdi></b> است.</p>
      <p>اگر اختلاف بیشتر است، برای لبه‌سازی (<bdi dir="ltr">Bevel</bdi>) به شکل <bdi dir="ltr">Fig. I-5</bdi> (<bdi dir="ltr">Acceptable Design for Unequal Wall Thickness</bdi>) همین استاندارد رجوع شود؛ ادامهٔ کار با قبول مسئولیت ممکن است.</p>
    </div>
  )
}
/** the joints with too big a step: the two pipes, their walls and the step, one row each */
function WallTable({ rows }: { rows: { key: string; no: string; s: Slot; w: { diffIn: number; diffMm: number } }[] }) {
  const thk = (v: number | null) => (v == null ? '—' : `${v.toFixed(3)}″`)
  return (
    <table className="sb-wtbl">
      <thead><tr>{rows.some((r) => r.no) && <th>سرجوش</th>}<th>لولهٔ قبل</th><th>لولهٔ بعد</th><th>اختلاف ضخامت</th></tr></thead>
      <tbody>{rows.map((r) => (
        <tr key={r.key}>{rows.some((x) => x.no) && <td><bdi dir="ltr"><b>{r.no}</b></bdi></td>}
          <td><bdi dir="ltr">{r.s.before.raw}</bdi> <small><bdi dir="ltr">{thk(r.s.before.thkIn)}</bdi></small></td>
          <td><bdi dir="ltr">{r.s.after.raw}</bdi> <small><bdi dir="ltr">{thk(r.s.after.thkIn)}</bdi></small></td>
          <td className="bad"><bdi dir="ltr">{r.w.diffIn.toFixed(3)}″ = {r.w.diffMm.toFixed(2)} mm</bdi></td></tr>
      ))}</tbody>
    </table>
  )
}
