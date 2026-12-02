import { useState, type ReactNode } from 'react'
import { Check, Link2, ShieldCheck, X } from 'lucide-react'
import { fa } from './common'
import { chainText } from '../lib/chainage'
import { fmtD } from '../../finance/components/fn'
import { tieCoatKey, tieTitle, type TieBoundary, type TieInput } from '../lib/tieIn'
import { CoatSheet } from './CoatSheet'
import type { CoatInput } from '../lib/lineWork'
import type { ResourceInput } from '../store/useExecutionStore'

/** one line of the tie-in crew: a person's trade or a machine, with how many work today and how many stand */
export interface CrewLine { kind: 'man' | 'equip'; section: string; name: string; on: number; off: number }
/**
 * The crew as the minute's manpower / machinery rows (active and inactive; the total is their sum). Started from today's
 * minute, only the lines changed are sent (the rest is already on it); started from an earlier day, every line in use
 * is sent — and the changed ones, so a line cleared to zero is cleared.
 */
export const crewResources = (lines: CrewLine[], was: CrewLine[], fromToday: boolean): ResourceInput[] => lines.filter((x, i) => (x.on !== was[i]?.on || x.off !== was[i]?.off) || (!fromToday && (x.on || x.off))).map((x) => ({
  kind: x.kind, section: x.section, name: x.name, totalQty: x.on + x.off, activeQty: x.on, idleQty: x.kind === 'equip' ? x.off : 0, stoppedQty: x.kind === 'man' ? x.off : 0, hours: 0,
}))
const parseNum = (v: string) => { const x = Number(v.replace(/[٫,]/g, '.').replace(/[۰-۹]/g, (c) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c)))); return v.trim() !== '' && Number.isFinite(x) ? x : null }

/**
 * «کانکشن و تای‌این» on the line workbench: every join between two neighbouring sections (a connection), sorted by where
 * it stands — waiting for a section to go into the trench, ready to be joined, or joined (with its minute) — and the
 * tie-ins to the gas-filled line at a section's start or end. A join opens its sheet: the weld, the pipe (or the cut pup)
 * closing the gap and the welders of each half.
 */
export function TieInStage({ boundaries, lowered, welders, crew, crewFrom, crewToday, disabled, onOpen, onSave, secs, liveFor }: {
  boundaries: TieBoundary[]; lowered: Map<string, unknown>; welders: { id: string; raw: string; fullName: string }[]; disabled: boolean
  /** the sections on the line, and the tie-in to the gas-filled line at one's start or end */ secs: number[]; liveFor: (sec: number, side: 'start' | 'end') => TieBoundary | null
  /** the crew lines to start from (today's minute, else the last tie-in minute: `crewFrom` names it) */ crew: CrewLine[]; crewFrom: string; /** the crew was read from today's own minute */ crewToday: boolean
  onOpen: (reportId: string) => void; onSave: (b: TieBoundary, x: TieInput, res: ResourceInput[]) => Promise<boolean>
}) {
  const [open, setOpen] = useState<TieBoundary | null>(null)
  const [liveSec, setLiveSec] = useState(secs[0] ?? 0), [liveSide, setLiveSide] = useState<'start' | 'end'>('start')
  // a tie-in to the gas-filled line has one section only (the gas line is «section 0»)
  const both = (b: TieBoundary) => (b.from === 0 || lowered.has(String(b.from))) && (b.to === 0 || lowered.has(String(b.to)))
  const wait = boundaries.filter((b) => !b.done && !both(b)), ready = boundaries.filter((b) => !b.done && both(b)), done = boundaries.filter((b) => b.done)
  const Col = ({ k, title, hint, n, children }: { k: string; title: string; hint: string; n: number; children: ReactNode }) => (
    <section className={`lw-col lw-col-${k}`} aria-label={title}>
      <header><b>{title}</b><em>{fa(n)}</em></header><small className="lw-col-hint">{hint}</small>
      <div className="lw-cards">{n ? children : <p className="lw-col-empty">—</p>}</div>
    </section>
  )
  const Join = ({ b }: { b: TieBoundary }) => (
    <span className="lw-tie-viz" aria-hidden><i className={lowered.has(String(b.from)) ? 'in' : ''} /><b className={b.done ? 'on' : ''} /><i className={lowered.has(String(b.to)) ? 'in' : ''} /></span>
  )
  const Card = ({ b, go }: { b: TieBoundary; go?: boolean }) => (
    <button type="button" className={`lw-scard${go ? ' lw-scard-go' : ''}`} disabled={go && disabled} onClick={() => (b.done ? onOpen(b.done.reportId) : setOpen(b))}>
      <header><b>{b.live ? (b.live === 'start' ? <>تای‌این: خط گازدار ← سکشن {fa(b.to)}</> : <>تای‌این: سکشن {fa(b.from)} ← خط گازدار</>) : <>کانکشن سکشن {fa(b.from)} ← {fa(b.to)}</>}</b><small dir="ltr">{chainText(b.km)}</small></header>
      <Join b={b} />
      <span className="lw-scard-sum"><bdi dir="ltr">{b.last.raw}</bdi> ⟷ <bdi dir="ltr">{b.first.raw}</bdi></span>
      {b.done
        ? <><span className="lw-scard-sum">سرجوش <bdi dir="ltr">{b.done.weldNo}</bdi> · صورتجلسهٔ <bdi dir="ltr">{b.done.reportNo}</bdi> · {fmtD(b.done.date)}</span><span className={`lw-badge ${b.done.approved ? 'ok' : ''}`}>{b.done.approved ? 'تأییدشده' : 'منتظر امضا'}</span></>
        : <span className="lw-scard-cta"><Link2 size={14} aria-hidden /> ثبت کانکشن</span>}
    </button>
  )
  return (
    <div className="lw-tiewrap">
    {/* a tie-in: the new line joined to a line already carrying gas, at a section's start or end */}
    {secs.length > 0 && (
      <div className="lw-livebar" role="group" aria-label="تای‌این به خط گازدار">
        <b><Link2 size={15} aria-hidden /> تای‌این به خط گازدار</b>
        <label>سکشن <select value={liveSec} onChange={(e) => setLiveSec(Number(e.target.value))}>{secs.map((s) => <option key={s} value={s}>{fa(s)}</option>)}</select></label>
        <label>سمت <select value={liveSide} onChange={(e) => setLiveSide(e.target.value as 'start' | 'end')}><option value="start">ابتدای سکشن</option><option value="end">انتهای سکشن</option></select></label>
        <button type="button" className="im-btn im-btn-sm" disabled={disabled} onClick={() => { const b = liveFor(liveSec, liveSide); if (b) setOpen(b) }}>ثبت تای‌این</button>
        <small>کانکشن = اتصال دو سکشن به هم · تای‌این = اتصال خط به بخش گازدار</small>
      </div>
    )}
    <div className="lw-lower">
      <Col k="work" title="منتظر لوله‌گذاری" hint="یک یا هر دو سکشن هنوز در کانال خوابانده نشده‌اند (ثبت ممکن است، ولی معمولاً پس از لوله‌گذاری)" n={wait.length}>{wait.map((b) => <Card key={`${b.from}-${b.to}`} b={b} />)}</Col>
      <Col k="ready" title="آمادهٔ کانکشن" hint="هر دو سکشن در کانال‌اند؛ دو سر را با کانکشن به هم وصل کنید" n={ready.length}>{ready.map((b) => <Card key={`${b.from}-${b.to}`} b={b} go />)}</Col>
      <Col k="done" title="وصل‌شده" hint="کانکشن یا تای‌این ثبت شده؛ سرجوش به درخواست رادیوگرافی می‌رود" n={done.length}>{done.map((b) => <Card key={`${b.from}-${b.to}`} b={b} />)}</Col>
      </div>
      {open && <TiePanel b={open} welders={welders} crew={crew} crewFrom={crewFrom} crewToday={crewToday} disabled={disabled} onClose={() => setOpen(null)} onSave={async (x, res) => { if (await onSave(open, x, res)) setOpen(null) }} />}
    </div>
  )
}

function TiePanel({ b, welders, crew, crewFrom, crewToday, disabled, onClose, onSave }: { b: TieBoundary; welders: { id: string; raw: string; fullName: string }[]; crew: CrewLine[]; crewFrom: string; crewToday: boolean; disabled: boolean; onClose: () => void; onSave: (x: TieInput, res: ResourceInput[]) => Promise<void> }) {
  const [cl, setCl] = useState<CrewLine[]>(crew)
  const [allCrew, setAllCrew] = useState(() => !crew.some((x) => x.on || x.off))
  const setQ = (i: number, k: 'on' | 'off', v: string) => setCl((o) => o.map((x, j) => (j === i ? { ...x, [k]: Math.max(0, Math.round(parseNum(v) ?? 0)) } : x)))
  const shown = (kind: 'man' | 'equip') => cl.map((x, i) => ({ x, i })).filter(({ x, i }) => x.kind === kind && (allCrew || x.on || x.off || crew[i]?.on || crew[i]?.off))
  const sum = (kind: 'man' | 'equip') => cl.filter((x) => x.kind === kind).reduce((a, x) => a + x.on, 0)
  const CrewList = ({ kind, title }: { kind: 'man' | 'equip'; title: string }) => { const rows = shown(kind); return (
    <div className="lw-crew" role="group" aria-label={title}>
      <div className="lw-crew-h"><b>{title}</b><small>فعال</small><small>غیرفعال</small></div>
      {rows.length ? rows.map(({ x, i }) => (
        <div key={i} className="lw-crew-r"><span>{x.name}</span>
          <input inputMode="numeric" dir="ltr" value={x.on || ''} onChange={(e) => setQ(i, 'on', e.target.value)} aria-label={`${x.name} — فعال`} />
          <input inputMode="numeric" dir="ltr" value={x.off || ''} onChange={(e) => setQ(i, 'off', e.target.value)} aria-label={`${x.name} — غیرفعال`} /></div>
      )) : <p className="lw-note">هنوز موردی نیست؛ «فهرست کامل» را بزنید.</p>}
    </div>
  ) }
  const [x, setX] = useState({ weldNo: b.live ? `TI-${b.live === 'start' ? b.to : b.from}` : `CN-${b.from}`, pipeNo: b.first.raw, lengthM: String(b.first.lengthM), cutM: '', thkIn: b.first.thkIn != null ? String(b.first.thkIn) : '', bend: '', rootR: '', rootL: '', capR: '', capL: '', routeN: '', canalN: '' })
  const put = (k: keyof typeof x) => (e: { target: { value: string } }) => setX({ ...x, [k]: e.target.value })
  const F = ({ k, label, unit, ltr = true }: { k: keyof typeof x; label: string; unit?: string; ltr?: boolean }) => (
    <label className="lw-field"><span>{label}</span>{unit ? <span className="lw-unit"><input inputMode="decimal" dir="ltr" value={x[k]} onChange={put(k)} /><em>{unit}</em></span> : <input dir={ltr ? 'ltr' : undefined} value={x[k]} onChange={put(k)} list={k.startsWith('root') || k.startsWith('cap') ? 'lw-tie-welders' : undefined} />}</label>
  )
  const len = parseNum(x.lengthM), cut = parseNum(x.cutM)
  return (
    <div className="im-overlay" onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="im-modal lw-lowmodal" role="dialog" aria-modal="true" aria-label={tieTitle(b, String)}>
        <header className="lw-low-head">
          <span className="lw-low-ico tie" aria-hidden><Link2 size={20} /></span>
          <div><div className="im-modal-title">{tieTitle(b, fa)}</div>
            <small>کیلومتر <span dir="ltr">{chainText(b.km)}</span> · {b.live ? <>{b.live === 'start' ? 'ابتدای' : 'انتهای'} سکشن، لولهٔ <bdi dir="ltr">{b.first.raw}</bdi> به خط گازدار</> : <>انتهای <bdi dir="ltr">{b.last.raw}</bdi> به ابتدای <bdi dir="ltr">{b.first.raw}</bdi></>}</small></div>
          <button type="button" className="im-modal-close" onClick={onClose} aria-label="بستن"><X size={16} /></button>
        </header>
        <div className="lw-low-body">
          <fieldset className="lw-check"><legend>سرجوش و لولهٔ اتصال</legend>
            <div className="lw-check-row">{F({ k: 'weldNo', label: 'شمارهٔ سرجوش' })}{F({ k: 'pipeNo', label: 'شمارهٔ لوله / پاپ' })}</div>
            <div className="lw-check-row">{F({ k: 'lengthM', label: 'طول لوله L(1)', unit: 'm' })}{F({ k: 'cutM', label: 'طول برش‌شده', unit: 'm' })}{F({ k: 'thkIn', label: 'ضخامت', unit: 'in' })}</div>
            {len != null && cut != null && cut > 0 && <p className="lw-note">طول باقی‌مانده L(2): <b dir="ltr">{(len - cut).toFixed(2)} m</b> — روی کروکی فرم چاپ می‌شود.</p>}
            {F({ k: 'bend', label: 'خم (اختیاری)', ltr: true })}
          </fieldset>
          <fieldset className="lw-check"><legend>مهر جوشکاران (WELDERS ID)</legend>
            <div className="lw-tie-grid" role="group" aria-label="مهر جوشکاران">
              <span /><b>R — سمت راست <bdi dir="ltr">(0-180)</bdi></b><b>L — سمت چپ <bdi dir="ltr">(180-0)</bdi></b>
              <b>ROOT &amp; HOT</b>{F({ k: 'rootR', label: 'ریشه و گرم · R' })}{F({ k: 'rootL', label: 'ریشه و گرم · L' })}
              <b>FILLING &amp; CAP</b>{F({ k: 'capR', label: 'پرکن و روکش · R' })}{F({ k: 'capL', label: 'پرکن و روکش · L' })}
            </div>
            <datalist id="lw-tie-welders">{welders.map((w) => <option key={w.id} value={w.raw}>{w.fullName}</option>)}</datalist>
            <div className="lw-check-row">{F({ k: 'routeN', label: 'جوشکاران سمت مسیر', unit: 'نفر' })}{F({ k: 'canalN', label: 'جوشکاران سمت کانال', unit: 'نفر' })}</div>
          </fieldset>
          <fieldset className="lw-check"><legend>نفرات و ماشین‌آلات <small className="lw-legend-sum">{fa(sum('man'))} نفر · {fa(sum('equip'))} دستگاه فعال</small></legend>
            <p className="lw-note">{crewFrom ? <>از {crewFrom} پر شد؛ </> : null}تعداد فعال و غیرفعال هر ردیف را بزنید. روی صورتجلسهٔ همین روز می‌نشیند و ثبت بعدی همان روز جایگزینش می‌کند. <button type="button" className="im-link" onClick={() => setAllCrew((v) => !v)}>{allCrew ? 'فقط موارد پرشده' : 'فهرست کامل'}</button></p>
            <div className="lw-crew-cols">{CrewList({ kind: 'man', title: 'نفرات' })}{CrewList({ kind: 'equip', title: 'ماشین‌آلات' })}</div>
          </fieldset>
          <p className="lw-note">با ثبت، یک ردیف در صورتجلسهٔ «TIE-IN &amp; CONNECTION» امروز ساخته می‌شود و محل کار، کیلومتر، جوشکاران و «{b.live ? (b.live === 'start' ? `TIE IN LIVE LINE TO SEC ${b.to}` : `TIE IN SEC ${b.from} TO LIVE LINE`) : `CONNECTION SEC ${b.from} TO SEC ${b.to}`}» روی سربرگ آن می‌نشیند.</p>
        </div>
        <footer className="py-foot">
          <button type="button" className="im-btn" onClick={onClose}>انصراف</button>
          <button type="button" className="im-btn im-btn-primary" disabled={disabled || !x.weldNo.trim()} onClick={() => void onSave({ weldNo: x.weldNo, pipeNo: x.pipeNo, lengthM: len, cutM: cut, thkIn: parseNum(x.thkIn), bend: x.bend,
            rootR: x.rootR, rootL: x.rootL, capR: x.capR, capL: x.capL, routeN: parseNum(x.routeN), canalN: parseNum(x.canalN) }, crewResources(cl, crew, crewToday))}><Link2 size={15} /> {b.live ? 'ثبت تای‌این' : 'ثبت کانکشن'}</button>
        </footer>
      </div>
    </div>
  )
}

/**
 * «پوشش سرجوش تای‌این»: the tie-in welds wait for their field-joint coating like the other joints — pick the ones
 * coated together and fill the same coating sheet (Coating1); each becomes a sheet of the day's coating minute.
 */
export function TieCoatStage({ boundaries, coats, carried, disabled, onOpen, onCoat }: {
  boundaries: TieBoundary[]; coats: Map<string, { reportNo: string; reportId: string; approved: boolean; date: string; result: string }>; carried: Record<string, string>; disabled: boolean
  onOpen: (reportId: string) => void; onCoat: (xs: { b: TieBoundary; x: CoatInput }[]) => Promise<boolean>
}) {
  const [sel, setSel] = useState<string[]>([])
  const bk = (b: TieBoundary) => `${b.from}-${b.to}`
  const [sheet, setSheet] = useState(false)
  const made = boundaries.filter((b) => b.done)
  const coated = (b: TieBoundary) => { const c = coats.get(tieCoatKey(b)); return c && c.result !== 'rej' ? c : undefined }
  const wait = made.filter((b) => !coated(b)), done = made.filter((b) => coated(b)), notYet = boundaries.filter((b) => !b.done).length
  const Col = ({ k, title, hint, n, children }: { k: string; title: string; hint: string; n: number; children: ReactNode }) => (
    <section className={`lw-col lw-col-${k}`} aria-label={title}><header><b>{title}</b><em>{fa(n)}</em></header><small className="lw-col-hint">{hint}</small>
      <div className="lw-cards">{n ? children : <p className="lw-col-empty">—</p>}</div></section>
  )
  const picked = wait.filter((b) => sel.includes(bk(b)))
  return (
    <div className="lw-lower lw-lower-2">
      <Col k="ready" title="منتظر پوشش" hint={`سرجوش‌های کانکشن و تای‌این ثبت‌شده؛ آن‌هایی را که با هم پوشش داده شده‌اند انتخاب کنید${notYet ? ` · ${fa(notYet)} محل اتصال هنوز وصل نشده` : ''}`} n={wait.length}>
        {wait.map((b) => { const on = sel.includes(bk(b)); return (
          <button key={bk(b)} type="button" className={`lw-scard lw-scard-go${on ? ' lw-scard-on' : ''}`} aria-pressed={on} disabled={disabled} onClick={() => setSel((a) => (on ? a.filter((x) => x !== bk(b)) : [...a, bk(b)]))}>
            <header><b>سرجوش <bdi dir="ltr">{b.done!.weldNo}</bdi></b><small dir="ltr">{chainText(b.km)}</small></header>
            <span className="lw-scard-sum">{tieTitle(b, fa)} · صورتجلسهٔ <bdi dir="ltr">{b.done!.reportNo}</bdi></span>
            <span className="lw-scard-cta">{on ? <><Check size={14} aria-hidden /> انتخاب شد</> : <><ShieldCheck size={14} aria-hidden /> انتخاب برای پوشش</>}</span>
          </button>
        ) })}
      </Col>
      <Col k="done" title="پوشش‌شده" hint="برگ پوشش سرجوش ثبت شده" n={done.length}>
        {done.map((b) => { const c = coated(b)!; return (
          <button key={bk(b)} type="button" className="lw-scard" onClick={() => onOpen(c.reportId)}>
            <header><b>سرجوش <bdi dir="ltr">{b.done!.weldNo}</bdi></b><small dir="ltr">{chainText(b.km)}</small></header>
            <span className="lw-scard-sum">صورتجلسهٔ <bdi dir="ltr">{c.reportNo}</bdi> · {fmtD(c.date)}</span>
            <span className={`lw-badge ${c.approved ? 'ok' : ''}`}>{c.approved ? 'تأییدشده' : 'منتظر امضا'}</span>
          </button>
        ) })}
      </Col>
      {picked.length > 0 && !sheet && (
        <div className="lw-selbar" role="status"><ShieldCheck size={16} aria-hidden /><span>{fa(picked.length)} سرجوش کانکشن / تای‌این انتخاب شده</span>
          <button type="button" className="im-btn im-btn-sm" onClick={() => setSel([])}>لغو انتخاب</button>
          <button type="button" className="im-btn im-btn-primary im-btn-sm" disabled={disabled} onClick={() => setSheet(true)}>تکمیل برگ پوشش</button></div>
      )}
      {sheet && picked.length > 0 && <CoatSheet title="پوشش سرجوش کانکشن و تای‌این" joints={picked.map((b) => ({ key: bk(b), no: b.done!.weldNo }))} carried={carried} disabled={disabled} onClose={() => setSheet(false)}
        onSave={async (xs) => { if (await onCoat(xs.map(({ key, x }) => ({ b: picked.find((b) => bk(b) === key)!, x })))) { setSel([]); setSheet(false) } }} />}
    </div>
  )
}
