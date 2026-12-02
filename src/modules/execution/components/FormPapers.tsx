import { chainText } from '../lib/chainage'
import type { ReactNode } from 'react'
import { fmtD } from '../../finance/components/fn'
import { thicknessSet } from './WeldingPaper'
import { fa } from './common'
import { registerKey } from '../lib/registers'
import type { PaperCtx } from './ReportPaper'
import { mk, usePaperFixes } from './paperFix'
import { useReportFixes } from '../store/useFixStore'
import type { ReportLine } from '../types'
import { PaperFoot, PaperHead } from './PaperHead'
import { FJ_CLOCKS } from '../lib/formCatalog'

/**
 * Paper layouts of the technical forms, drawn like the contractor's printed sheets. Every one starts with the same head
 * (project, title band, report number / day / page — `PaperHead`) and ends with the same foot (`PaperFoot`); the
 * signatures are the report's signature row under the paper.
 */
export const PAPER_FORMS = new Set(['backfill', 'sand', 'rock_shield', 'geotextile', 'bend', 'weld_repair', 'bond_test', 'fj_coating', 'string', 'rt_request', 'rt_request_rp', 'rt_report', 'pipe_entry', 'lowering', 'tie_in', 'pipe_permit', 'geogrid'])

const d = (l: ReportLine | undefined, k: string) => (!l || l.detail[k] == null ? '' : String(l.detail[k]))
const f2 = (x: number) => x.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
/** 21.683 → 21+683 (kilometre stationing as printed on the sheets) */
const kmTxt = (v: unknown) => chainText(v)
const tick = (on: boolean) => (on ? '✓' : '')
const pad = <T,>(n: number, list: T[]): (T | undefined)[] => Array.from({ length: n }, (_, i) => list[i])
const t3 = (v: unknown) => (v === '' || v == null || !Number.isFinite(Number(v)) ? '' : `${Number(v).toFixed(3)}"`)
const ACC_REJ: Record<string, string> = { acc: 'ACC', rej: 'REJ' }
const h = (c: PaperCtx, k: string) => String(c.report.data[k] ?? '')
/** the pages a list of rows takes, `per` rows a page (one page at least) */
const pagesOf = (n: number, per: number) => Math.max(1, Math.ceil(n / per))

function Sign({ c, left, right }: { c: PaperCtx; left: string; right: string }) {
  const r = c.report, who = (u: string | null) => (u ? c.people.get(u) ?? '' : '')
  return <div className="fp-sign"><div><b>{left}</b><span dir="auto">{who(r.submittedBy ?? r.createdBy)}</span></div><div><b>{right}</b><span dir="auto">{r.reviewedAt && (r.status === 'approved' || r.status === 'partially_approved') ? who(r.reviewedBy) : ''}</span></div></div>
}
/** one page of a form: the common head, the body, the common foot */
function Page({ c, children, page = 1, pages = 1, info, dir = 'rtl', cls = '' }: { c: PaperCtx; children: ReactNode; page?: number; pages?: number; info?: [ReactNode, ReactNode][]; dir?: 'rtl' | 'ltr'; cls?: string }) {
  return <div className={`fp-page ${cls}`} dir={dir}><PaperHead c={c} page={page} pages={pages} info={info} />{children}<PaperFoot c={c} page={page} pages={pages} /></div>
}
const Wrap = ({ children }: { children: ReactNode }) => <div className="mt-printable fp-wrap">{children}</div>
const Notes = ({ c }: { c: PaperCtx }) => <div className="fp-notes" dir="rtl"><b>توضیحات:</b> {c.report.notes}</div>

/* ---------- the cumulative statistics band under the ground forms: every counter of the form, before / today / until now ---------- */
function Stats({ c }: { c: PaperCtx }) {
  const ms = c.form?.metrics ?? [], got = c.metrics ?? []
  return <>
    <div className="fp-band">آمار تجمیعی</div>
    <table className="fp-tbl fp-stat" dir="rtl">
      <thead><tr><th>شرح عملیات</th><th>تا قبل</th><th>امروز</th><th>تاکنون</th></tr></thead>
      <tbody>{ms.map((m) => { const g = got.filter((x) => x.metric.key === m.key), sum = (k: 'prior' | 'today' | 'total') => g.reduce((t, x) => t + x[k], 0); return <tr key={m.key}><td><b>{m.label}</b> <small>({m.unit})</small></td><td>{f2(sum('prior'))}</td><td>{f2(sum('today'))}</td><td>{f2(sum('total'))}</td></tr> })}</tbody>
    </table>
  </>
}

/* ---------- sand padding / backfill & bund / geotextile : NO, Sec.No., Joint From/To, Km From/To, Result, Remark — one table per operation + statistics ---------- */
function JointKm({ c }: { c: PaperCtx }) {
  const k = c.form?.key
  const parts: { band: string; rows: ReportLine[]; min: number }[] = k === 'backfill'
    ? [{ band: 'بکفیل', rows: c.lines.filter((l) => l.detail.kind !== 'bund'), min: 5 }, { band: 'گرده ماهی', rows: c.lines.filter((l) => l.detail.kind === 'bund'), min: 5 }]
    : [{ band: k === 'geotextile' ? 'ژئوتکستایل' : 'خاک سرندی', rows: c.lines, min: 10 }]
  return (
    <Wrap><Page c={c} info={[['Contract No.', h(c, 'contractNo')]]}>
      {parts.map((p) => (
        <div key={p.band}>
          <div className="fp-band fp-band-op">{p.band}</div>
          <table className="fp-tbl fp-ground" dir="ltr">
            <thead>
              <tr><th rowSpan={2}>NO</th><th rowSpan={2}>Sec.No.</th><th colSpan={2}>Joint</th><th colSpan={2}>Km</th><th colSpan={2}>Result</th><th rowSpan={2} className="fp-wide">Remark</th></tr>
              <tr><th>From</th><th>To</th><th>From</th><th>To</th><th>Acc</th><th>Rej</th></tr>
            </thead>
            <tbody>{pad(Math.max(p.min, p.rows.length), p.rows).map((l, i) => <tr key={i} className={i === p.rows.length && p.rows.length > 0 ? 'fp-strike' : undefined}><td>{i + 1}</td><td>{mk(l, 'sec', d(l, 'sec'))}</td><td>{mk(l, 'jointFrom', d(l, 'jointFrom'))}</td><td>{mk(l, 'jointTo', d(l, 'jointTo'))}</td><td>{mk(l, 'kmFrom', kmTxt(l?.detail.kmFrom), kmTxt)}</td><td>{mk(l, 'kmTo', kmTxt(l?.detail.kmTo), kmTxt)}</td><td className="fp-tick">{tick(d(l, 'result') === 'acc')}</td><td className="fp-tick">{tick(d(l, 'result') === 'rej')}</td><td>{mk(l, 'remark', d(l, 'remark'))}</td></tr>)}</tbody>
          </table>
        </div>
      ))}
      <Stats c={c} />
      <Notes c={c} />
      <Sign c={c} left="نماینده پیمانکار" right="نماینده نظارت" />
    </Page></Wrap>
  )
}

/* ---------- rock shield / geotextile / geogrid: NO, Sec No, Weld No. From/To, Length, Location (Km), Sheet or Roll (NO), the material's facts, Remark + statistics ---------- */
const ZONE_BASE = ['sec', 'jointFrom', 'jointTo', 'lengthM', 'kmFrom', 'kmTo', 'sheetNo', 'rollNo', 'remark']
function RockShield({ c }: { c: PaperCtx }) {
  const rock = c.form?.key === 'rock_shield', cnt = rock ? 'sheetNo' : 'rollNo'
  const extra = (c.form?.columns ?? []).filter((f) => !ZONE_BASE.includes(f.key))
  const rows = pad(Math.max(10, c.lines.length), c.lines)
  const loc = (l?: ReportLine) => (l && (l.detail.kmFrom != null || l.detail.kmTo != null) ? `${kmTxt(l.detail.kmFrom)} – ${kmTxt(l.detail.kmTo)}` : '')
  const len = (l?: ReportLine) => (l && l.detail.lengthM !== '' && l.detail.lengthM != null ? f2(Number(l.detail.lengthM)) : '')
  return (
    <Wrap><Page c={c} info={[['Application Standard', h(c, 'standard') || 'API 1104 - 2021'], ['Contract', h(c, 'contractNo')], ['Weather', h(c, 'weather')]]}>
      <table className="fp-tbl fp-ground" dir="ltr">
        <thead>
          <tr><th rowSpan={2}>NO</th><th rowSpan={2}>Sec No</th><th colSpan={2}>Weld No.</th><th rowSpan={2}>Length<br />(m)</th><th rowSpan={2}>Location (Km)</th><th rowSpan={2}>{rock ? 'Sheet (NO)' : 'Roll (NO)'}</th>{extra.map((f) => <th key={f.key} rowSpan={2}>{f.label}</th>)}<th rowSpan={2} className="fp-wide">Remark</th></tr>
          <tr><th>From</th><th>To</th></tr>
        </thead>
        <tbody>{rows.map((l, i) => <tr key={i} className={i === c.lines.length && c.lines.length > 0 ? 'fp-strike' : undefined}><td>{i + 1}</td><td>{mk(l, 'sec', d(l, 'sec'))}</td><td>{mk(l, 'jointFrom', d(l, 'jointFrom'))}</td><td>{mk(l, 'jointTo', d(l, 'jointTo'))}</td><td>{mk(l, 'lengthM', len(l))}</td><td>{loc(l)}</td><td>{mk(l, cnt, d(l, cnt))}</td>{extra.map((f) => <td key={f.key}>{mk(l, f.key, d(l, f.key))}</td>)}<td>{mk(l, 'remark', d(l, 'remark'))}</td></tr>)}</tbody>
      </table>
      <Stats c={c} />
      <Notes c={c} />
      <Sign c={c} left="نماینده پیمانکار" right="نماینده نظارت" />
    </Page></Wrap>
  )
}

/* ---------- bending ---------- */
function Bend({ c }: { c: PaperCtx }) {
  const rows = pad(18, c.lines)
  return (
    <Wrap><Page c={c} info={[['BEND MACHINE MODEL', h(c, 'machine')]]}>
      <table className="fp-tbl" dir="ltr">
        <thead>
          <tr><th colSpan={2}>BEND RESULT</th><th colSpan={2}>OVALITY</th><th colSpan={2}>Bend</th><th colSpan={4}>PIPE</th><th>LOCATION</th><th rowSpan={3}>ROW</th></tr>
          <tr><th rowSpan={2}>REJ.</th><th rowSpan={2}>ACC.</th><th rowSpan={2}>%</th><th rowSpan={2}>mm</th><th colSpan={2}>DIRECT.</th><th rowSpan={2}>DIA<br />(in)</th><th rowSpan={2}>LENGTH<br />(m)</th><th rowSpan={2}>W.T<br />(mm)</th><th rowSpan={2}>Pipe<br />No.</th><th rowSpan={2}>Km</th></tr>
          <tr><th>Left/Right</th><th>Sag/Over</th></tr>
        </thead>
        <tbody>{rows.map((l, i) => <tr key={i}><td>{d(l, 'result') === 'rej' ? 'REJ.' : ''}</td><td>{d(l, 'result') === 'acc' ? 'ACC.' : ''}</td><td>{mk(l, 'ovalPct', d(l, 'ovalPct'))}</td><td>{mk(l, 'ovalMm', d(l, 'ovalMm'))}</td><td>{mk(l, 'dirLR', d(l, 'dirLR'))}</td><td>{mk(l, 'dirSO', d(l, 'dirSO'))}</td><td>{mk(l, 'diaIn', d(l, 'diaIn'))}</td><td>{mk(l, 'lengthM', d(l, 'lengthM'))}</td><td>{mk(l, 'wtMm', d(l, 'wtMm'))}</td><td>{mk(l, 'pipeNo', d(l, 'pipeNo'))}</td><td>{mk(l, 'km', kmTxt(l?.detail.km), kmTxt)}</td><td>{i + 1}</td></tr>)}</tbody>
      </table>
      <Notes c={c} />
      <Sign c={c} left="نماینده پیمانکار" right="نماینده دستگاه نظارت" />
    </Page></Wrap>
  )
}

/* ---------- weld repair daily report (Rep rep): Row, Sec., Weld no., STAMP No., Defect type & location, Repair status, VT, RT request (No / Yes) ---------- */
function WeldRepair({ c }: { c: PaperCtx }) {
  const PER = 20, pages = pagesOf(c.lines.length, PER), r = c.report
  const man = c.resources.filter((x) => x.kind === 'man'), eq = c.resources.filter((x) => x.kind === 'equip')
  // the radiography requested again after the repair (RP / RS / RT request), on or after this report's day
  const reReq = (l: ReportLine | undefined) => { if (!l) return undefined; const q = c.reRequests?.get(`${registerKey(l.detail.sec)}|${registerKey(l.detail.weldNo)}`); return q && q.date >= r.reportDate ? q : undefined }
  return (
    <Wrap>{Array.from({ length: pages }, (_, p) => {
      const rows = pad(PER, c.lines.slice(p * PER, (p + 1) * PER))
      const last = p === pages - 1
      return (
        <Page key={p} c={c} page={p + 1} pages={pages}>
          <table className="fp-tbl fp-rep" dir="ltr">
            <thead>
              <tr><th rowSpan={2}>Row</th><th rowSpan={2}>Sec.</th><th rowSpan={2}>Weld no.</th><th rowSpan={2}>STAMP No.</th><th rowSpan={2} className="fp-wide">Defect Type and Location of Defect</th><th colSpan={2}>Repair Status</th><th rowSpan={2}>VT CHECK</th><th colSpan={2}>RT Request no.</th></tr>
              <tr><th>Not Done</th><th>Done</th><th>No</th><th>Yes</th></tr>
            </thead>
            <tbody>{rows.map((l, i) => { const q = reReq(l); return (
              <tr key={i}><td>{p * PER + i + 1}</td><td>{mk(l, 'sec', d(l, 'sec'))}</td><td>{mk(l, 'weldNo', d(l, 'weldNo'))}</td><td>{mk(l, 'stamp', d(l, 'stamp'))}</td>
                <td>{mk(l, 'defectType', d(l, 'defectType'))}{d(l, 'defectLoc') && <> — {mk(l, 'defectLoc', d(l, 'defectLoc'))}</>}</td>
                <td className="fp-tick">{tick(!!l && d(l, 'repairDone') !== 'done')}</td><td className="fp-tick">{tick(d(l, 'repairDone') === 'done')}</td>
                <td>{ACC_REJ[d(l, 'vtCheck')] ?? d(l, 'vtCheck')}</td>
                <td className="fp-tick">{tick(!!l && !q)}</td><td>{q ? <b dir="ltr">✓ {q.reqNo}</b> : ''}</td></tr>
            ) })}</tbody>
          </table>
          {last && (man.length > 0 || eq.length > 0) && <>
            <div className="fp-band">نفرات و ماشین‌آلات</div>
            <div className="fp-res" dir="rtl">
              <table className="fp-tbl"><thead><tr><th>ردیف</th><th>فعال</th><th>نیروی انسانی</th></tr></thead><tbody>{pad(Math.max(4, man.length), man).map((x, i) => <tr key={i}><td>{i + 1}</td><td>{x && x.activeQty ? x.activeQty : ''}</td><td>{x?.name ?? ''}</td></tr>)}</tbody></table>
              <table className="fp-tbl"><thead><tr><th>غیر فعال</th><th>فعال</th><th>ماشین آلات</th></tr></thead><tbody>{pad(Math.max(4, eq.length), eq).map((x, i) => <tr key={i}><td>{x && x.idleQty ? x.idleQty : ''}</td><td>{x && x.activeQty ? x.activeQty : ''}</td><td>{x?.name ?? ''}</td></tr>)}</tbody></table>
            </div>
          </>}
          {last && <><Notes c={c} /><Sign c={c} left="نماینده پیمانکار" right="نماینده محترم دستگاه نظارت" /></>}
        </Page>
      )
    })}</Wrap>
  )
}

/* ---------- field-joint coating test: one sheet per weld ---------- */
const Box = ({ on, children }: { on: boolean; children: ReactNode }) => <span className="fp-opt"><i className={on ? 'on' : ''}>{on ? '✓' : ''}</i>{children}</span>
function CoatTest({ c }: { c: PaperCtx }) {
  const r = c.report, sheets = c.lines.length ? c.lines : [undefined]
  const eq: [string, string][] = [['رطوبت سنج ( Psychrometer )', 'eqPsy'], ['دماسنج ( Pyrometer )', 'eqPyro'], ['زبری سنج سطح', 'eqRough'], ['منفذیاب ( Holiday Detector )', 'eqHol'], ['ضخامت سنج پوشش', 'eqThk'], ['دستگاه آزمایش چسبندگی ( Peel Test )', 'eqPeel']]
  const who = (u: string | null) => (u ? c.people.get(u) ?? '' : '')
  return (
    <Wrap>
      {sheets.map((l, p) => (
        <Page key={p} c={c} page={p + 1} pages={sheets.length} cls="fp-bo" info={[['Contract No.', h(c, 'contractNo')], ['Form No.', h(c, 'formNo')]]}>
          <div className="fp-bo-row"><span>شماره سرجوش : <b>{d(l, 'weldNo')}</b></span><span>شماره سکشن : <b>{d(l, 'sec')}</b></span><span>ساعت : <b>{d(l, 'testTime')}</b></span></div>
          <div className="fp-bo-sec"><div className="fp-bo-k">آزمایش چسبندگی پوشش</div><div className="fp-bo-v">
            <div className="fp-bo-grid"><div className="fp-bo-k2">میزان چسبندگی ( Kg/Cm )</div><div>
              <div className="fp-bo-l"><span>به سطح لوله : ( kg/2cm^2 ) <b>{d(l, 'adhPipe')}</b></span><Box on={d(l, 'adhPipeOk') === 'ok'}>تایید</Box><Box on={d(l, 'adhPipeOk') === 'rej'}>مردود</Box></div>
              <div className="fp-bo-l"><span>به پوشش اصلی : ( kg/2cm^2 ) <b>{d(l, 'adhMain')}</b></span><Box on={d(l, 'adhMainOk') === 'ok'}>تایید</Box><Box on={d(l, 'adhMainOk') === 'rej'}>مردود</Box></div></div></div>
            <div className="fp-bo-grid"><div className="fp-bo-k2">نوع جدایش</div><div>
              <Box on={d(l, 'sepType') === 'pe_adhesive'}>جدایش لایه پلی اتیلن از چسب</Box><br />
              <Box on={d(l, 'sepType') === 'epoxy'}>جدایش لایه پلی اتیلن و چسب از لایه اپوکس</Box><br />
              <Box on={d(l, 'sepType') === 'full'}>جدایش کامل پوشش از سطح لوله</Box></div></div>
          </div></div>
          <div className="fp-bo-sec"><div className="fp-bo-k">شرایط ظاهری پوشش</div><div className="fp-bo-v">
            <div className="fp-bo-l">وجود هوا زیر پوشش <Box on={d(l, 'defects') === 'air'}>{''}</Box> چروک <Box on={d(l, 'defects') === 'wrinkle'}>{''}</Box> ترک <Box on={d(l, 'defects') === 'crack'}>{''}</Box> سوختگی <Box on={d(l, 'defects') === 'burn'}>{''}</Box> عدم خروج چسب از لبه های نوار <Box on={d(l, 'defects') === 'edge'}>{''}</Box> منفذ <Box on={d(l, 'defects') === 'hole'}>{''}</Box></div>
            <div className="fp-bo-l">چسبندگی پچ سرجوش ( Clousre Patch ) : <Box on={d(l, 'patch') === 'ok'}>مناسب</Box><Box on={d(l, 'patch') === 'bad'}>نامناسب</Box></div>
            <div className="fp-bo-l">همپوشانی ( Over Lap ) مناسب روی پوشش اصلی لوله : <Box on={d(l, 'overlap') === 'yes'}>دارد</Box><Box on={d(l, 'overlap') === 'no'}>ندارد</Box></div>
            <div className="fp-bo-l"><Box on={d(l, 'appearance') === 'ok'}>تایید</Box><Box on={d(l, 'appearance') === 'rej'}>عدم تایید</Box></div>
          </div></div>
          <div className="fp-bo-sec"><div className="fp-bo-k">تست منفذیابی</div><div className="fp-bo-v">
            <div className="fp-bo-l">ولتاژ آزمایش : <Box on={d(l, 'holVolt') === 'ok'}>تایید</Box><Box on={d(l, 'holVolt') === 'rej'}>عدم تایید</Box> تعداد منافذ : <b>{d(l, 'holCount')}</b> <Box on={d(l, 'holAction') === 'repair'}>تعمیر</Box><Box on={d(l, 'holAction') === 'defect'}>منافذ</Box><Box on={d(l, 'holAction') === 'final'}>تایید نهایی</Box></div>
          </div></div>
          <table className="fp-tbl fp-eq" dir="rtl">
            <thead><tr><th>تجهیزات موردنیاز تست و بازرسی کارگاه</th><th>موجود است</th><th>موجود نیست</th><th>کالیبره است</th><th>کالیبره نیست</th></tr></thead>
            <tbody>{eq.map(([name, k]) => { const v = d(l, k); return <tr key={k}><td>{name}</td><td className="fp-tick">{tick(v === 'ok' || v === 'uncal')}</td><td className="fp-tick">{tick(v === 'na')}</td><td className="fp-tick">{tick(v === 'ok')}</td><td className="fp-tick">{tick(v === 'uncal' || v === 'na')}</td></tr> })}</tbody>
          </table>
          <div className="fp-notes"><b>توضیحات :</b> {d(l, 'remark') || r.notes}</div>
          <div className="fp-sign"><div><b>ناظر</b><span dir="auto">{r.reviewedAt && (r.status === 'approved' || r.status === 'partially_approved') ? who(r.reviewedBy) : ''}</span></div><div><b>نماینده پیمانکار</b><span dir="auto">{who(r.submittedBy ?? r.createdBy)}</span></div></div>
        </Page>
      ))}
    </Wrap>
  )
}

/* ---------- field-joint coating (Coating1): one sheet per joint ---------- */
function FjCoating({ c }: { c: PaperCtx }) {
  const r = c.report, sheets = c.lines.length ? c.lines : [undefined]
  const who = (u: string | null) => (u ? c.people.get(u) ?? '' : '')
  return (
    <Wrap>
      {sheets.map((l, p) => {
        // a row's own value; older minutes kept the conditions and materials on the header
        const v = (k: string, old?: string) => d(l, k) || h(c, k) || (old ? d(l, old) || h(c, old) : '')
        const pt = (hr: number, n: number) => d(l, `t${hr}_${n}`) || (n === 1 && ![1, 2, 3, 4].some((i) => d(l, `t${hr}_${i}`)) ? d(l, `thk${hr}`) : '')
        return (
          <Page key={p} c={c} page={p + 1} pages={sheets.length} cls="fp-bo fp-fj" info={[['Contract No.', h(c, 'contractNo')], ['Form No.', h(c, 'formNo')]]}>
            <div className="fp-bo-row"><span>شماره سرجوش : <b dir="ltr">{d(l, 'weldNo')}</b></span><span>شماره سکشن : <b dir="ltr">{d(l, 'sec')}</b></span><span>ساعت : <b dir="ltr">{v('time')}</b></span></div>
            <div className="fp-bo-sec"><div className="fp-bo-k">شرایط محیطی</div><div className="fp-bo-v">
              <div className="fp-bo-l"><span>رطوبت نسبی : <b dir="ltr">{v('humidity')}</b> ٪</span><span>درجه حرارت محیط : <b dir="ltr">{v('ambientC')}</b> °C</span></div>
              <div className="fp-bo-l"><span>نقطه شبنم : <b dir="ltr">{v('dewC')}</b> °C</span><span>درجه حرارت سطح لوله : <b dir="ltr">{v('pipeC')}</b> °C</span></div>
              <div className="fp-bo-l">وضعیت جوی : <Box on={v('weather') === 'ok'}>مناسب</Box><Box on={v('weather') === 'rainy'}>بارانی</Box><Box on={v('weather') === 'stormy'}>طوفانی (باد و خاک)</Box></div>
            </div></div>
            <div className="fp-bo-sec"><div className="fp-bo-k">وضعیت شن سندبلاست</div><div className="fp-bo-v">
              <div className="fp-bo-l"><Box on={v('sandCond') === 'soil'}>خاک زیاد</Box><Box on={v('sandCond') === 'wet'}>مرطوب</Box><Box on={v('sandCond') === 'greasy'}>آلوده به چربی</Box><Box on={v('sandCond') === 'ok'}>تأیید</Box></div>
              <div className="fp-bo-l">دانه بندی : <Box on={v('grading') === 'bad'}>نامناسب</Box><Box on={v('grading') === 'ok'}>مناسب</Box></div>
            </div></div>
            <div className="fp-bo-sec"><div className="fp-bo-k">وضعیت هوای سندبلاست</div><div className="fp-bo-v">
              <div className="fp-bo-l"><span>فشار : <b dir="ltr">{v('airPressure')}</b></span>رطوبت همراه هوا : <Box on={v('airMoist') === 'has'}>دارد</Box><Box on={v('airMoist') === 'none'}>ندارد</Box></div>
              <div className="fp-bo-l">روغن همراه هوا : <Box on={v('airOil') === 'has'}>دارد</Box><Box on={v('airOil') === 'none'}>ندارد</Box><span className="fp-gap" /><Box on={v('airOk') === 'ok'}>مناسب</Box><Box on={v('airOk') === 'bad'}>نامناسب</Box></div>
            </div></div>
            <div className="fp-bo-sec"><div className="fp-bo-k">درجه تمیزی سطح <span dir="ltr">SA 2½</span></div><div className="fp-bo-v">
              <div className="fp-bo-l"><Box on={v('cleanliness') === 'ok'}>تأیید</Box><Box on={v('cleanliness') === 'rej'}>مردود</Box><Box on={v('cleanliness') === 'redo'}>آماده سازی مجدد</Box></div>
            </div></div>
            <div className="fp-bo-sec"><div className="fp-bo-k">میزان زبری سطح<br /><small>(حداقل ۶۵ میکرون)</small></div><div className="fp-bo-v">
              <div className="fp-bo-l">{[1, 2, 3, 4].map((n) => <span key={n}>({fa(n)}) <b dir="ltr">{v(`rough${n}`, n === 1 ? 'roughness' : undefined)}</b></span>)}<span className="fp-gap" /><Box on={v('roughOk') === 'ok'}>تأیید</Box><Box on={v('roughOk') === 'rej'}>مردود</Box></div>
            </div></div>
            <div className="fp-bo-sec"><div className="fp-bo-k">وضعیت زبری لوله در محل <span dir="ltr">CUT BACK</span></div><div className="fp-bo-v">
              <div className="fp-bo-l"><Box on={v('cutback') === 'ok'}>تأیید</Box><Box on={v('cutback') === 'rej'}>مردود</Box></div>
              <div className="fp-bo-l">آلودگی سطح لوله به نمک، روغن، گرد و خاک و … : <Box on={v('contam') === 'has'}>دارد</Box><Box on={v('contam') === 'none'}>ندارد</Box></div>
            </div></div>
            <table className="fp-tbl fp-fj-t" dir="rtl"><tbody>
              <tr><th rowSpan={2} className="fp-fj-k">مشخصات غلاف حرارتی انقباضی</th><th>نام شرکت و کشور سازنده</th><th>نوع عایق سرجوش</th><th>شماره تولید</th><th>تاریخ تولید</th></tr>
              <tr><td dir="auto">{v('maker')}</td><td dir="auto">{v('sleeveType')}</td><td dir="ltr">{v('prodNo')}</td><td dir="ltr">{v('prodDate')}</td></tr>
            </tbody></table>
            <table className="fp-tbl fp-fj-t" dir="rtl">
              <thead><tr><th className="fp-fj-k">مشخصات پرایمر اپوکسی دوجزئی</th><th>نوع و کد</th><th>شماره تولید</th><th>تاریخ تولید</th><th>نسبت ترکیب</th></tr></thead>
              <tbody>
                <tr><td className="fp-fj-k" dir="ltr">Base - A جزء</td><td rowSpan={2} dir="auto">{v('primerType')}</td><td dir="ltr">{v('baseNo')}</td><td dir="ltr">{v('baseDate')}</td><td dir="auto">{v('baseMix', 'mixRatio')}</td></tr>
                <tr><td className="fp-fj-k" dir="ltr">Cure - B جزء</td><td dir="ltr">{v('cureNo')}</td><td dir="ltr">{v('cureDate')}</td><td dir="auto">{v('cureMix', 'mixRatio')}</td></tr>
              </tbody>
            </table>
            <table className="fp-tbl fp-fj-t" dir="rtl"><tbody>
              <tr><th rowSpan={5} className="fp-fj-k">ضخامت سنجی<br />(بر مبنای میکرون)</th><th>موقعیت اندازه گیری</th>{[1, 2, 3, 4].map((n) => <th key={n}>نقطه {fa(n)}</th>)}</tr>
              {FJ_CLOCKS.map((hr) => <tr key={hr}><th>ساعت {fa(hr)}</th>{[1, 2, 3, 4].map((n) => <td key={n} dir="ltr">{pt(hr, n)}</td>)}</tr>)}
            </tbody></table>
            <div className="fp-bo-row"><span>نتیجه : <Box on={d(l, 'result') === 'acc'}>پذیرفته</Box><Box on={d(l, 'result') === 'rej'}>مردود</Box></span></div>
            <div className="fp-notes"><b>توضیحات :</b> {d(l, 'remark') || r.notes}</div>
            <div className="fp-sign"><div><b>ناظر</b><span dir="auto">{r.reviewedAt && (r.status === 'approved' || r.status === 'partially_approved') ? who(r.reviewedBy) : ''}</span></div><div><b>نماینده پیمانکار</b><span dir="auto">{who(r.submittedBy ?? r.createdBy)}</span></div></div>
          </Page>
        )
      })}
    </Wrap>
  )
}

/* ---------- stringing: two blocks of 23 pipes + summary per wall thickness ---------- */
function StringPaper({ c }: { c: PaperCtx }) {
  const r = c.report, thk = thicknessSet(r.data.thkSet), PER = 46
  const pages = pagesOf(c.lines.length, PER)
  const colOf = (l: ReportLine) => thk.findIndex((t) => t > 0 && Math.abs(t - (Number(l.detail.thkIn) || 0)) < 0.0005)
  const pr = (key: string, i: number) => (c.metrics ?? []).filter((m) => m.metric.key === key && Math.abs((Number(m.group) || 0) - thk[i]) < 0.0005).reduce((x, m) => x + m.prior, 0)
  const priorLen = thk.map((_, i) => pr('length', i)), priorJ = thk.map((_, i) => pr('joints', i))
  const sum = (a: number[]) => a.reduce((x, y) => x + y, 0)
  const nf0 = (x: number) => x.toLocaleString('en-US'), nf2 = f2
  const half = (rows: (ReportLine | undefined)[], from: number) => rows.map((l, i) => (
    <tr key={i}><td>{fa(from + i + 1)}</td><td>{mk(l, 'pipeNo', d(l, 'pipeNo'))}</td><td>{mk(l, 'lengthM', l && l.detail.lengthM !== '' && l.detail.lengthM != null ? Number(l.detail.lengthM).toFixed(2) : '')}</td><td>{mk(l, 'thkIn', t3(l?.detail.thkIn))}</td><td className="fp-tick">{tick(d(l, 'origin') === 'factory')}</td><td className="fp-tick">{tick(d(l, 'origin') === 'depot')}</td></tr>
  ))
  return (
    <Wrap>
      {Array.from({ length: pages }, (_, p) => {
        const slice = c.lines.slice(p * PER, (p + 1) * PER), before = c.lines.slice(0, p * PER)
        const rows = pad(PER, slice)
        const lenOf = (ls: ReportLine[]) => thk.map((_, i) => ls.filter((l) => colOf(l) === i).reduce((x, l) => x + (Number(l.detail.lengthM) || 0), 0))
        const cntOf = (ls: ReportLine[]) => thk.map((_, i) => ls.filter((l) => colOf(l) === i).length)
        const yL = lenOf(before).map((x, i) => x + priorLen[i]), tL = lenOf(slice), yJ = cntOf(before).map((x, i) => x + priorJ[i]), tJ = cntOf(slice)
        const nL = yL.map((x, i) => x + tL[i]), nJ = yJ.map((x, i) => x + tJ[i])
        return (
          <Page key={p} c={c} page={p + 1} pages={pages}>
            <div className="fp-2col">
              {[0, 1].map((b) => (
                <table key={b} className="fp-tbl" dir="rtl">
                  <thead><tr><th rowSpan={2}>ردیف</th><th rowSpan={2}>شماره لوله</th><th rowSpan={2}>طول لوله</th><th rowSpan={2}>ضخامت</th><th colSpan={2}>وضعیت</th></tr><tr><th>حمل از کارخانه</th><th>حمل از دپو</th></tr></thead>
                  <tbody>{half(rows.slice(b * 23, b * 23 + 23), p * PER + b * 23)}</tbody>
                </table>
              ))}
            </div>
            <table className="fp-tbl fp-sumstr">
              <thead>
                <tr><th rowSpan={2}>ردیف</th><th rowSpan={2}>ضخامت ( اینچ)</th><th colSpan={2}>تا روز قبل</th><th colSpan={2}>امروز</th><th colSpan={2}>تا امروز</th><th colSpan={2}>جمع کل</th></tr>
                <tr><th>تعداد شاخه</th><th>متراژ</th><th>تعداد شاخه</th><th>متراژ</th><th>تعداد شاخه</th><th>متراژ</th><th>تعداد شاخه</th><th>متراژ</th></tr>
              </thead>
              <tbody>{thk.map((t, i) => (
                <tr key={i}><td>{fa(i + 1)}</td><td><b>{t ? `${t.toFixed(3)}"` : ''}</b></td><td>{nf0(yJ[i])}</td><td>{nf2(yL[i])}</td><td>{tJ[i]}</td><td>{nf2(tL[i])}</td><td>{nf0(nJ[i])}</td><td>{nf2(nL[i])}</td>
                  {i === 0 && <><td rowSpan={4}><b>{nf0(sum(nJ))}</b></td><td rowSpan={4}><b>{nf2(sum(nL))}</b></td></>}</tr>
              ))}</tbody>
            </table>
            <Notes c={c} />
            <Sign c={c} left="نماینده پیمانکار" right="نماینده دستگاه نظارت" />
          </Page>
        )
      })}
    </Wrap>
  )
}

/* ---------- radiography request — full (Req full): two stamp rows per weld, L = left side of the pipe, R = right side ---------- */
function RtRequest({ c }: { c: PaperCtx }) {
  const PER = 20, pages = pagesOf(c.lines.length, PER)
  // a row written without stamps takes them from the joint's welding row
  const ws = (l: ReportLine | undefined) => (l ? c.weldStamps?.get(`${registerKey(l.detail.sec)}|${registerKey(l.detail.weldNo)}`) : undefined)
  const st = (l: ReportLine | undefined, suf: '' | 'C') => (['Root', 'Hot', 'Fill', 'Cap'] as const).map((k) => <td key={k}>{d(l, `stamp${k}${suf}`) || ws(l)?.[`stamp${k}${suf}`] || ''}</td>)
  return (
    <Wrap>
      {Array.from({ length: pages }, (_, p) => {
        const rows = pad(PER, c.lines.slice(p * PER, (p + 1) * PER))
        return (
          <Page key={p} c={c} page={p + 1} pages={pages} dir="ltr" info={[['Pipe', <span dir="ltr">{h(c, 'pipeSpec')}</span>], ['REQ NO', <span dir="ltr">{h(c, 'reqNo')}</span>]]}>
            <table className="fp-tbl fp-rt">
              <thead>
                <tr><th rowSpan={2}>NO</th><th rowSpan={2}>sec</th><th rowSpan={2}>WELD NO</th><th rowSpan={2}>THK (inch)</th><th rowSpan={2}>DIA/OD<br />(INCH)</th><th colSpan={5}>WELDERS STAMP</th><th rowSpan={2} className="fp-wide">Remark</th></tr>
                <tr><th>L<br />R</th><th>Root</th><th>Hot</th><th>Fill</th><th>CAP</th></tr>
              </thead>
              <tbody>{rows.map((l, i) => [
                <tr key={`a${i}`} className="fp-top"><td rowSpan={2}>{p * PER + i + 1}</td><td rowSpan={2}>{mk(l, 'sec', d(l, 'sec'))}</td><td rowSpan={2}>{mk(l, 'weldNo', d(l, 'weldNo'))}</td><td rowSpan={2}>{mk(l, 'thkIn', t3(l?.detail.thkIn))}</td><td rowSpan={2}>{mk(l, 'odIn', d(l, 'odIn'))}</td><td><b>L</b></td>{st(l, 'C')}<td rowSpan={2}>{mk(l, 'remark', d(l, 'remark'))}</td></tr>,
                <tr key={`b${i}`}><td><b>R</b></td>{st(l, '')}</tr>,
              ])}</tbody>
            </table>
            {p === pages - 1 && <Sign c={c} left="Contractor" right="Consultant" />}
          </Page>
        )
      })}
    </Wrap>
  )
}

/* ---------- radiography request — repair (Req rp.rs.rt): only the repaired segment is shot again ---------- */
function RtRequestRp({ c }: { c: PaperCtx }) {
  const PER = 22, pages = pagesOf(c.lines.length, PER)
  return (
    <Wrap>
      {Array.from({ length: pages }, (_, p) => {
        const rows = pad(PER, c.lines.slice(p * PER, (p + 1) * PER))
        return (
          <Page key={p} c={c} page={p + 1} pages={pages} dir="ltr" info={[['Pipe', <span dir="ltr">{h(c, 'pipeSpec')}</span>], ['REQ NO', <span dir="ltr">{h(c, 'reqNo')}</span>]]}>
            <table className="fp-tbl fp-rt">
              <thead>
                <tr><th rowSpan={2}>NO</th><th rowSpan={2}>sec</th><th rowSpan={2}>WELD NO</th><th rowSpan={2}>THK (inch)</th><th rowSpan={2}>DIA/OD<br />(INCH)</th><th colSpan={3}>REQUEST</th><th rowSpan={2}>Repair<br />Welder</th><th rowSpan={2}>Segment<br />(cm)</th><th rowSpan={2} className="fp-wide">Remark</th></tr>
                <tr><th>RP</th><th>RS</th><th>RT</th></tr>
              </thead>
              <tbody>{rows.map((l, i) => { const k = d(l, 'repKind').toUpperCase(); return (
                <tr key={i}><td>{p * PER + i + 1}</td><td>{mk(l, 'sec', d(l, 'sec'))}</td><td>{mk(l, 'weldNo', d(l, 'weldNo'))}</td><td>{mk(l, 'thkIn', t3(l?.detail.thkIn))}</td><td>{mk(l, 'odIn', d(l, 'odIn'))}</td>
                  <td className="fp-tick">{tick(!!l && (k === 'RP' || !['RS', 'RT'].includes(k)))}</td><td className="fp-tick">{tick(k === 'RS')}</td><td className="fp-tick">{tick(k === 'RT')}</td>
                  <td>{mk(l, 'stNo', d(l, 'stNo'))}</td><td>{mk(l, 'segment', d(l, 'segment'))}</td><td>{mk(l, 'remark', d(l, 'remark'))}</td></tr>
              ) })}</tbody>
            </table>
            {p === pages - 1 && <Sign c={c} left="Contractor" right="Consultant" />}
          </Page>
        )
      })}
    </Wrap>
  )
}

/* ---------- radiography report (rep rt.): the films' results, filled from the film interpretation of the quality module ---------- */
function RtReport({ c }: { c: PaperCtx }) {
  const PER = 20, pages = pagesOf(c.lines.length, PER)
  const tech = h(c, 'technique').toUpperCase(), src = h(c, 'source')
  const Ck = ({ on }: { on: boolean }) => <i className={`fp-ck${on ? ' on' : ''}`}>{on ? '✓' : ''}</i>
  const kinds = ['RS', 'RT', 'CO', 'RC'] as const
  return (
    <Wrap>
      {Array.from({ length: pages }, (_, p) => {
        const rows = pad(PER, c.lines.slice(p * PER, (p + 1) * PER))
        return (
          <Page key={p} c={c} page={p + 1} pages={pages} dir="ltr">
            <table className="fp-tbl fp-rtr-h">
              <tbody>
                <tr><td colSpan={3}><b>CONTRACTOR:</b> {h(c, 'rtContractor') || c.orgName}</td><td colSpan={2}><b>CODE/STANDARD:</b> {h(c, 'code')}</td></tr>
                <tr>
                  <td><b>SOURCE TYPE:</b><br /><b>Focal Spot:</b> {h(c, 'focal')}<br /><b>Isotope:</b> {h(c, 'isotope')}</td>
                  <td><span className="fp-ckl">X-Ray <Ck on={src === 'x'} /></span> <span className="fp-ckl">Gamma-Ray <Ck on={src === 'gamma'} /></span><br /><b>Source Strength:</b> {h(c, 'strength')}<br /><b>Time Exposure:</b> {h(c, 'exposure')}</td>
                  <td><b>IQI:</b> {h(c, 'iqi')}<br /><b>Sensitivity:</b> {h(c, 'sensitivity')}<br /><b>Type Of Film:</b> {h(c, 'film')}</td>
                  <td><b>Inspection Subject</b><br /><b>Groove Type:</b> {h(c, 'groove')}<br /><b>Welding Process:</b> {h(c, 'process')}</td>
                  <td><b>Inspection Method</b><br /><span className="fp-ckl"><Ck on={tech.startsWith('DWS')} /> DWS</span> <b>SFD/FFD:</b> {h(c, 'sfd')}<br /><span className="fp-ckl"><Ck on={tech.startsWith('SWS')} /> SWS</span><br /><span className="fp-ckl"><Ck on={tech.startsWith('DWD')} /> DWD</span> <b>Ug (mm):</b> {h(c, 'ug')}</td>
                </tr>
              </tbody>
            </table>
            <table className="fp-tbl fp-rtr">
              <thead>
                <tr><th rowSpan={2}>Row</th><th rowSpan={2}>RT Req.<br />No.</th><th rowSpan={2}>Sec.</th><th rowSpan={2}>weld no.</th><th rowSpan={2}>OD<br />(Inch)</th><th rowSpan={2}>W.T.<br />(Inch)</th><th colSpan={6}>Result</th><th rowSpan={2} className="fp-wide">Defect Type &amp; Location</th></tr>
                <tr><th>Acc.</th><th>Rep.</th>{kinds.map((k) => <th key={k}>{k}</th>)}</tr>
              </thead>
              <tbody>{rows.map((l, i) => { const res = d(l, 'result'), kind = d(l, 'repairKind').toUpperCase(), round = Number(l?.detail.round) || 0; return (
                <tr key={i}><td>{p * PER + i + 1}</td><td>{mk(l, 'rtReqNo', d(l, 'rtReqNo'))}</td><td>{mk(l, 'sec', d(l, 'sec'))}</td><td>{mk(l, 'weldNo', d(l, 'weldNo'))}</td><td>{mk(l, 'odIn', d(l, 'odIn'))}</td><td>{mk(l, 'thkIn', t3(l?.detail.thkIn))}</td>
                  <td className="fp-tick">{tick(res === 'acc')}</td><td className="fp-tick">{tick(res === 'rep' && kind !== 'CO')}</td>
                  {kinds.map((k) => <td key={k} className="fp-tick">{tick(res === 'rep' && kind === k)}</td>)}
                  <td className="fp-left">{mk(l, 'defect', d(l, 'defect'))}{round > 0 && <small> (repair film R{round})</small>}</td></tr>
              ) })}</tbody>
            </table>
            {p === pages - 1 && <Sign c={c} left="Radiography Contractor" right="Supervision" />}
          </Page>
        )
      })}
    </Wrap>
  )
}

/* ---------- pipe delivery record (صورتجلسه ورود لوله) ---------- */
function PipeEntry({ c }: { c: PaperCtx }) {
  const r = c.report, thk = thicknessSet(r.data.thkSet), PER = 24, pages = pagesOf(c.lines.length, PER)
  const val = (key: string, i: number, f: 'prior' | 'today' | 'total') => (c.metrics ?? []).filter((m) => m.metric.key === key && Math.abs((Number(m.group) || 0) - thk[i]) < 0.0005).reduce((x, m) => x + m[f], 0)
  const jd2 = (v: unknown) => (v ? fmtD(String(v)) : '')
  return (
    <Wrap>
      {Array.from({ length: pages }, (_, p) => {
        const rows = pad(PER, c.lines.slice(p * PER, (p + 1) * PER))
        return (
          <Page key={p} c={c} page={p + 1} pages={pages} info={[['نوع بارگیری', h(c, 'loadType')], ['مبداء بارگیری', h(c, 'origin')], ['محل دپو', h(c, 'depot')]]}>
            <table className="fp-tbl fp-pe" dir="ltr">
              <thead><tr><th>ردیف</th><th>شماره<br />WAY BILL</th><th>شماره لوله</th><th>طول بارنامه<br />(m)</th><th>ضخامت<br />(in)</th><th>سایز<br />(in)</th><th>شماره بارنامه</th><th>شماره کامیون</th><th>تاریخ بارگیری</th><th>تاریخ تخلیه</th><th className="fp-wide">وضعیت</th></tr></thead>
              <tbody>{rows.map((l, i) => <tr key={i} className={i === c.lines.length - p * PER && c.lines.length > 0 ? 'fp-strike' : undefined}><td>{p * PER + i + 1}</td><td>{mk(l, 'wayBill', d(l, 'wayBill'))}</td><td>{mk(l, 'pipeNo', d(l, 'pipeNo'))}</td><td>{mk(l, 'lengthM', l && l.detail.lengthM !== '' && l.detail.lengthM != null ? Number(l.detail.lengthM).toFixed(2) : '')}</td><td>{mk(l, 'thkIn', t3(l?.detail.thkIn))}</td><td>{mk(l, 'sizeIn', d(l, 'sizeIn'))}</td><td>{mk(l, 'billNo', d(l, 'billNo'))}</td><td>{mk(l, 'truckNo', d(l, 'truckNo'))}</td><td>{jd2(l?.detail.loadDate)}</td><td>{jd2(l?.detail.unloadDate)}</td><td>{mk(l, 'status', d(l, 'status'))}</td></tr>)}</tbody>
            </table>
            {p === pages - 1 && <>
              <div className="fp-pe-sum" dir="rtl">
                <table className="fp-tbl">
                  <tbody>{thk.map((t, i) => [
                    <tr key={`a${i}`}><td>جمع متراژ کل این گزارش</td><td><b>{f2(val('length', i, 'today'))}</b></td><td rowSpan={2}><b>{t ? `${t.toFixed(3)}"` : ''}</b></td><td>تعداد شاخه این گزارش</td><td><b>{val('joints', i, 'today')}</b></td></tr>,
                    <tr key={`b${i}`}><td>متراژ کل لوله‌های رسیده تاکنون</td><td><b>{f2(val('length', i, 'total'))}</b></td><td>کل شاخه رسیده تاکنون</td><td><b>{val('joints', i, 'total').toLocaleString('en-US')}</b></td></tr>,
                  ])}
                    <tr className="fp-grey"><td>جمع کل لوله‌های رسیده تاکنون</td><td><b>{f2(thk.reduce((x, _, i) => x + val('length', i, 'total'), 0))}</b></td><td /><td>جمع کل لوله‌های رسیده تاکنون</td><td><b>{thk.reduce((x, _, i) => x + val('joints', i, 'total'), 0).toLocaleString('en-US')}</b></td></tr>
                  </tbody>
                </table>
              </div>
              <div className="fp-note1">مقادیر فوق با احتساب یک شاخه لوله ۰/۴۰۶ اینچ بدون پوشش به طول ۱۲/۰۷ متر می‌باشند.</div>
              <Sign c={c} left="پیمانکار" right="دستگاه نظارت" />
            </>}
          </Page>
        )
      })}
    </Wrap>
  )
}

/* ---------- lowering & holiday ---------- */
function Lowering({ c }: { c: PaperCtx }) {
  const r = c.report
  const main = c.lines.filter((l) => d(l, 'kind') !== 'crossing'), cross = c.lines.filter((l) => d(l, 'kind') === 'crossing')
  const mr = pad(5, main), cr = pad(10, cross)
  const hol = (l: ReportLine | undefined) => ACC_REJ[d(l, 'holiday')] ?? d(l, 'holiday')
  const mt = (key: string, f: 'prior' | 'today' | 'total') => (c.metrics ?? []).filter((m) => m.metric.key === key).reduce((x, m) => x + m[f], 0)
  const sumM = main.reduce((x, l) => x + (Number(l.detail.loweredM) || 0), 0), sumN = main.reduce((x, l) => x + (Number(l.detail.loweredNo) || 0), 0)
  const sumC = cross.reduce((x, l) => x + (Number(l.detail.crossingM) || 0), 0)
  const q = (v: unknown) => (v === '' || v == null ? '' : Number(v).toFixed(2))
  return (
    <Wrap><Page c={c} dir="ltr" cls="fp-low" info={[['Contract No.', h(c, 'contractNo')], ['Form No.', h(c, 'formNo')], ['Specification Reference', h(c, 'specRef')], ['Application Standard', h(c, 'standard')], ['Weather', h(c, 'weather')]]}>
      <table className="fp-tbl">
        <thead><tr><th rowSpan={2}>No.</th><th rowSpan={2}>Line/Sec<br />No.</th><th colSpan={2}>Weld No.</th><th colSpan={2}>Location (Km)</th><th rowSpan={2}>Lowered<br />(m)</th><th rowSpan={2}>Lowered<br />(No)</th><th rowSpan={2}>Holiday Result</th><th rowSpan={2} className="fp-wide">Remark</th></tr><tr><th>From</th><th>To</th><th>From</th><th>To</th></tr></thead>
        <tbody>
          {mr.map((l, i) => <tr key={i} className={i === main.length && main.length > 0 ? 'fp-strike' : undefined}><td>{i + 1}</td><td>{mk(l, 'lineSec', d(l, 'lineSec'))}</td><td>{mk(l, 'weldFrom', d(l, 'weldFrom'))}</td><td>{mk(l, 'weldTo', d(l, 'weldTo'))}</td><td>{mk(l, 'kmFrom', kmTxt(l?.detail.kmFrom), kmTxt)}</td><td>{mk(l, 'kmTo', kmTxt(l?.detail.kmTo), kmTxt)}</td><td>{q(l?.detail.loweredM)}</td><td>{mk(l, 'loweredNo', d(l, 'loweredNo'))}</td><td>{hol(l)}</td><td>{mk(l, 'remark', d(l, 'remark'))}</td></tr>)}
          <tr className="fp-tot"><td colSpan={6}>Total (m)</td><td>{f2(sumM)}</td><td>{sumN}</td><td colSpan={2} /></tr>
        </tbody>
      </table>
      {main.some((l) => ['trenchDepthM', 'trenchWidthM', 'trenchOk', 'padHeightCm', 'padSpacingM', 'padOk', 'holVoltKv'].some((k) => d(l, k) !== '')) && (
        <table className="fp-tbl">
          <thead><tr><th colSpan={9}>Trench, Padding &amp; Holiday Check</th></tr>
            <tr><th>Line/Sec No.</th><th>Trench Depth (m)</th><th>Trench Width (m)</th><th>Trench (Civil)</th><th>Pillow Height (cm)</th><th>Pillow Spacing (m)</th><th>Padding (Civil)</th><th>Holiday Voltage (kV)</th><th>Holiday Result</th></tr></thead>
          <tbody>{main.map((l, i) => <tr key={i}><td>{d(l, 'lineSec')}</td><td>{d(l, 'trenchDepthM')}</td><td>{d(l, 'trenchWidthM')}</td><td>{ACC_REJ[d(l, 'trenchOk')] ?? ''}</td>
            <td>{d(l, 'padHeightCm')}</td><td>{d(l, 'padSpacingM')}</td><td>{ACC_REJ[d(l, 'padOk')] ?? ''}</td><td>{d(l, 'holVoltKv')}</td><td>{hol(l)}</td></tr>)}</tbody>
        </table>
      )}
      <div className="fp-low-split">
        <table className="fp-tbl">
          <thead><tr><th colSpan={7}>Passage With Crossing</th></tr><tr><th rowSpan={2}>No.</th><th rowSpan={2}>Line/Sec<br />No</th><th rowSpan={2}>Crossing<br />Name/Type</th><th colSpan={2}>Weld No.</th><th rowSpan={2}>Length(m)</th><th rowSpan={2}>Holiday<br />result</th></tr><tr><th>From</th><th>To</th></tr></thead>
          <tbody>{cr.map((l, i) => <tr key={i}><td>{i + 1}</td><td>{mk(l, 'lineSec', d(l, 'lineSec'))}</td><td>{mk(l, 'crossing', d(l, 'crossing'))}</td><td>{mk(l, 'weldFrom', d(l, 'weldFrom'))}</td><td>{mk(l, 'weldTo', d(l, 'weldTo'))}</td><td>{q(l?.detail.crossingM)}</td><td>{hol(l)}</td></tr>)}
            <tr className="fp-tot"><td colSpan={5}>Total (m)</td><td>{sumC ? f2(sumC) : ''}</td><td /></tr></tbody>
        </table>
        <table className="fp-tbl"><thead><tr><th>Remark</th></tr></thead><tbody><tr><td className="fp-remark-box">{r.notes}</td></tr></tbody></table>
      </div>
      <div className="fp-low-foot">
        <div><b>Quantities</b></div>
        <table className="fp-tbl fp-low-q"><tbody>
          <tr><td>Unt. Yesterday (Qty.):</td><td>{mt('lowN', 'prior')}</td><td>Unt. yesterday (m):</td><td>{f2(mt('lowM', 'prior'))}</td></tr>
          <tr><td>Today (Qty.):</td><td>{mt('lowN', 'today')}</td><td>Today (m):</td><td>{f2(mt('lowM', 'today'))}</td></tr>
          <tr><td>Total (Qty.):</td><td>{mt('lowN', 'total')}</td><td>Total (m):</td><td>{f2(mt('lowM', 'total'))}</td></tr>
        </tbody></table>
      </div>
      <div className="fp-low-sign">{['Contractor', 'Consultant'].map((t) => <div key={t}><b>{t}</b><p>Name</p><p>Date</p><p>Sign</p></div>)}</div>
    </Page></Wrap>
  )
}

/* ---------- tie-in & connection (CONE REP) ---------- */
function TieIn({ c }: { c: PaperCtx }) {
  const r = c.report, hd = r.data
  const equip = c.resources.filter((x) => x.kind === 'equip'), man = c.resources.filter((x) => x.kind === 'man')
  const list = [...man.map((x) => ({ name: x.name, on: x.activeQty, off: x.leaveQty + x.stoppedQty })), ...equip.map((x) => ({ name: x.name, on: x.activeQty, off: x.idleQty }))]
  const rows = pad(Math.max(18, list.length), list), lines = pad(Math.max(4, c.lines.length), c.lines)
  const meters = c.lines.reduce((x, l) => x + (Number(l.detail.lengthM) || 0), 0)
  const sk = c.lines.filter((l) => d(l, 'weldNo') || d(l, 'pipeNo')).slice(0, 3)
  const L = (v: unknown) => (v === '' || v == null ? '' : String(Number(v)))
  // welds and metres per wall thickness: today, and until today (with the days before)
  const thk = [0.406, 0.562, 0.688, 0.75]
  const near = (a: number, b: number) => Math.abs(a - b) < 0.0005
  const today = thk.map((t) => c.lines.filter((l) => near(Number(l.detail.thkIn) || 0, t)))
  const pr = (key: string, t: number | null) => (c.metrics ?? []).filter((m) => m.metric.key === key && (t == null || near(Number(m.group) || 0, t))).reduce((x, m) => x + m.prior, 0)
  return (
    <Wrap><Page c={c}>
      <div className="fp-tie" dir="ltr">
        <table className="fp-tbl fp-tie-res" dir="rtl">
          <thead><tr><th>نفرات و ماشین آلات</th><th>فعال</th><th>غیر فعال</th></tr></thead>
          <tbody>{rows.map((x, i) => <tr key={i}><td>{x?.name ?? ''}</td><td>{x && x.on ? x.on : ''}</td><td>{x && x.off ? x.off : ''}</td></tr>)}</tbody>
        </table>
        <div className="fp-tie-info" dir="rtl">
          <div className="fp-tie-r"><span>کیلومتر : <b>{kmTxt(hd.km)}</b></span><span>محل کار : <b>{String(hd.workPlace ?? '')}</b></span></div>
          <div className="fp-tie-r"><span>نوع کار و متراژ : <b dir="ltr">{String(hd.workType ?? '') || 'TIE IN-CONNECTION'}</b></span><span>متر <b>{meters ? meters.toFixed(2) : ''}</b></span></div>
          <div className="fp-tie-r"><span>قطر و مشخصات لوله : <b dir="ltr">{String(hd.pipeSpec ?? '')}</b></span></div>
          <div className="fp-tie-r"><span>تعداد جوشکاران : <b>{L(hd.weldersCount)}</b></span><span>سمت مسیر : <b>{L(hd.routeN)}</b></span><span>سمت کانال : <b>{L(hd.canalN)}</b></span></div>
          <table className="fp-tbl" dir="ltr">
            <thead><tr><th colSpan={4}>WELDERS ID</th></tr><tr><th colSpan={2}>ROOT &amp; HOT</th><th colSpan={2}>FILLING &amp; CAP</th></tr><tr><th>0-180 (R)</th><th>180-0 (L)</th><th>0-180 (R)</th><th>180-0 (L)</th></tr></thead>
            <tbody><tr><td><b>{String(hd.wid1 ?? '')}</b></td><td><b>{String(hd.wid2 ?? '')}</b></td><td><b>{String(hd.wid3 ?? '')}</b></td><td><b>{String(hd.wid4 ?? '')}</b></td></tr></tbody>
          </table>
          <div className="fp-sub">شماره سکشن و سرجوش‌های انجام شده امروز</div>
          <table className="fp-tbl" dir="ltr">
            <thead><tr><th>ROW</th><th>SEC</th><th>WELD NO.</th><th>PIPE NO.</th><th>LENGTH</th><th>THK</th><th>BEND</th></tr></thead>
            <tbody>{lines.map((l, i) => <tr key={i}><td>{i + 1}</td><td><b>{mk(l, 'sec', d(l, 'sec'))}</b></td><td><b>{mk(l, 'weldNo', d(l, 'weldNo'))}</b></td><td><b>{mk(l, 'pipeNo', d(l, 'pipeNo'))}</b></td><td><b>{mk(l, 'lengthM', l && l.detail.lengthM !== '' && l.detail.lengthM != null ? Number(l.detail.lengthM).toFixed(2) : '')}</b></td><td><b>{t3(l?.detail.thkIn)}</b></td><td><b>{d(l, 'bendDeg')}</b></td></tr>)}</tbody>
          </table>
          <div className="fp-notes fp-tie-n"><b>توضیحات :</b> {r.notes}</div>
        </div>
      </div>
      <table className="fp-tbl fp-tie-sum" dir="rtl">
        <thead><tr><th rowSpan={3}>ضخامت<br />IN</th><th colSpan={4}>جمع سرجوش و متراژ</th></tr><tr><th colSpan={2}>امروز</th><th colSpan={2}>تا امروز</th></tr><tr><th>سرجوش</th><th>متراژ</th><th>سرجوش</th><th>متراژ</th></tr></thead>
        <tbody>
          {thk.map((t, i) => { const n = today[i].length, m = today[i].reduce((x, l) => x + (Number(l.detail.lengthM) || 0), 0); return (
            <tr key={t}><td><b>{t.toFixed(3)}</b></td><td>{n}</td><td>{f2(m)}</td><td>{n + pr('welds', t)}</td><td>{f2(m + pr('length', t))}</td></tr>) })}
          <tr className="fp-grey"><td><b>مجموع</b></td><td>{c.lines.length}</td><td>{f2(meters)}</td><td>{c.lines.length + pr('welds', null)}</td><td>{f2(meters + pr('length', null))}</td></tr>
        </tbody>
      </table>
      <div className="fp-band fp-sk">کروکی : <u dir="ltr">{(() => { const end = (v: unknown) => (String(v ?? '') === 'LIVE' ? 'LIVE LINE' : `SEC ${String(v ?? '')}`); return `${hd.workType === 'CONNECTION' ? 'CONNECTION' : 'TIE IN'} ${end(hd.tieSecFrom)} TO ${end(hd.tieSecTo)}` })()}</u></div>
      <div className="fp-sketch" dir="ltr">
        <svg viewBox="0 0 600 70" preserveAspectRatio="none" aria-hidden="true"><rect x="6" y="10" width="588" height="46" rx="22" fill="none" stroke="#000" strokeWidth="1.5" />{sk.slice(1).map((_, i) => <line key={i} x1={200 + i * 200} y1="10" x2={200 + i * 200} y2="56" stroke="#000" strokeWidth="1.5" strokeDasharray="4 3" />)}</svg>
        <div className="fp-sk-cols">{sk.map((l, i) => { const len = Number(l.detail.lengthM) || 0, cut = Number(l.detail.cutM) || 0; return (
          <div key={i}><b>W : {d(l, 'weldNo')}</b><b>P : {d(l, 'pipeNo')}</b><span>L (1) : {L(len)}</span><span>L(برش شده) : {cut ? L(cut) : 0}</span><span>L(2) : {L(len - cut)}</span><b>THK : {t3(l.detail.thkIn)}</b></div>) })}</div>
      </div>
      <Sign c={c} left="نماینده پیمانکار" right="نماینده دستگاه نظارت" />
    </Page></Wrap>
  )
}

/* ---------- pipe factory release permit (مجوز خروج لوله از کارخانه) ---------- */
function PipePermit({ c }: { c: PaperCtx }) {
  const r = c.report, hd = r.data, rows = pad(Math.max(6, c.lines.length), c.lines)
  const v = (k: string) => String(hd[k] ?? '')
  const dt = (k: string) => (hd[k] ? fmtD(String(hd[k])) : '')
  return (
    <Wrap><Page c={c} cls="fp-pp" info={[['تولیدکننده', v('supplier')], ['شماره سند', v('docNo')], ['تاریخ سند', dt('docDate')], ['شماره بارنامه', v('billNo')]]}>
      <div className="fp-pp-meta"><div><span>خریدار: {v('buyer') || c.orgName}</span><span>سایز لوله : "{v('sizeIn')}</span><span>ضخامت: "{hd.thkIn ? Number(hd.thkIn).toFixed(3) : ''}</span></div></div>
      <table className="fp-tbl">
        <thead><tr><th>ردیف</th><th>مشخصات کالا</th><th>شماره لوله</th><th>متراژ شاخه</th></tr></thead>
        <tbody>{rows.map((l, i) => <tr key={i}><td>{i + 1}</td><td dir="ltr">{l ? d(l, 'goods') || 'PIPE COATED 30" 3 LAY PE' : ''}</td><td>{mk(l, 'pipeNo', d(l, 'pipeNo'))}</td><td>{l && l.detail.lengthM !== '' && l.detail.lengthM != null ? <>{d(l, 'checked') === 'yes' && <span className="fp-tick">✓ </span>}{Number(l.detail.lengthM).toFixed(2)}</> : ''}</td></tr>)}</tbody>
      </table>
      <p className="fp-pp-p">بدین‌وسیله تأیید می‌گردد لوله‌های مندرج در این برگ خروجی صحیح و سالم تحویل اینجانب {v('receiver')} گردید.</p>
      <div className="fp-pp-box"><span>وسیله نقلیه شماره <b dir="ltr">{v('truck')}</b> به رانندگی <b>{v('driver')}</b> در تاریخ <b>{dt('exitDate')}</b> از شرکت حمل و نقل <b>{v('carrier')}</b></span><strong>مجاز است لوله‌های فوق را از کارخانه خارج نماید.</strong></div>
      <div className="fp-pp-sign">{['انبار محصول', 'بازرسی درب خروج', 'واحد کنترل کیفیت', 'ثبت اسناد'].map((t) => <div key={t}><b>{t}</b></div>)}</div>
    </Page></Wrap>
  )
}

export function FormPaper({ c }: { c: PaperCtx }) {
  usePaperFixes(useReportFixes(c.report.id))
  switch (c.form?.key) {
    case 'backfill': case 'sand': return <JointKm c={c} />
    case 'rock_shield': case 'geotextile': case 'geogrid': return <RockShield c={c} />
    case 'string': return <StringPaper c={c} />
    case 'rt_request': return <RtRequest c={c} />
    case 'rt_request_rp': return <RtRequestRp c={c} />
    case 'rt_report': return <RtReport c={c} />
    case 'pipe_entry': return <PipeEntry c={c} />
    case 'lowering': return <Lowering c={c} />
    case 'tie_in': return <TieIn c={c} />
    case 'pipe_permit': return <PipePermit c={c} />
    case 'bend': return <Bend c={c} />
    case 'weld_repair': return <WeldRepair c={c} />
    case 'bond_test': return <CoatTest c={c} />
    case 'fj_coating': return <FjCoating c={c} />
    default: return null
  }
}
