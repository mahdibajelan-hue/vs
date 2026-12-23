import { Fragment, useEffect, useMemo, useState } from 'react'
import { ChevronDown, ChevronLeft, FileSpreadsheet, FileText, Lock, LockOpen, Pencil, Save, X } from 'lucide-react'
import { JalaliDateInput } from '../../components/common/JalaliDateInput'
import { pressable } from '../../lib/pressable'
import { jalaliText } from '../execution/lib/periods'
import { fa, pct } from '../execution/components/common'
import { creditAt } from '../execution/lib/engine/engineering'
import type { EpcModel } from '../execution/lib/useEpcModel'
import { useEpcStore } from '../execution/store/useEpcStore'
import { useExecutionStore } from '../execution/store/useExecutionStore'
import { useMasterDataStore } from '../masterdata/store/useMasterDataStore'
import { KpiCard, NumInput, Section } from '../finance/components/fn'
import { canonDiscipline } from '../engineering/lib/disciplines'
import { xlsxDownload } from '../engineering/lib/reportOutput'
import { breakdown, creditsError, emptyContract, groupBy, stepShares, type BdContract, type Credits } from './bdCore'
import { useBdStore } from './useBdStore'
import './basicdesign.css'

const rial = (n: number) => fa(Math.round(n))
const day = (x: string | null) => (x ? jalaliText(x) : '—')
const STAGES: { k: keyof Credits; label: string }[] = [{ k: 'first', label: 'ارسال اول (Rev A)' }, { k: 'later', label: 'ارسال‌های بعدی (Rev B و بعد)' }, { k: 'noted', label: 'تأیید با ملاحظات' }, { k: 'approved', label: 'تأیید نهایی + مهر AFD' }]
const DEDUCT: { k: 'advPct' | 'retPct' | 'insPct' | 'taxPct' | 'vatPct'; label: string }[] = [{ k: 'advPct', label: 'کسر پیش‌پرداخت از هر صورت‌وضعیت' }, { k: 'retPct', label: 'حسن انجام کار' }, { k: 'insPct', label: 'بیمه' }, { k: 'taxPct', label: 'مالیات' }, { k: 'vatPct', label: 'ارزش افزوده (اضافه می‌شود)' }]

/**
 * «قرارداد» — the design consultant's contract: its terms, and its amount broken down to each document by weight and to
 * the steps of the document's cycle. This breakdown is what the statements are computed from.
 */
export function BdContractPage({ m, projectId }: { m: EpcModel; projectId: string }) {
  const bd = useBdStore()
  const epc = useEpcStore()
  const ex = useExecutionStore()
  const manage = ex.can(projectId, '*') || ex.can(projectId, 'configure')
  const c = bd.contract ?? emptyContract(projectId)
  const [edit, setEdit] = useState(false)
  const [shut, setShut] = useState<Set<string>>(new Set())
  const docs = useMemo(() => epc.basicDocs.filter((d) => d.projectId === projectId), [epc.basicDocs, projectId])
  const slices = useMemo(() => breakdown(docs, c.amount), [docs, c.amount])
  const credit = (id: string) => { const d = m.docById.get(id); return d ? creditAt(d, m.today, m.rules.credits) : 0 }
  const rows = slices.map((s) => { const p = credit(s.doc.id); return { ...s, pct: p, earned: Math.round(s.amount * p) } })
  const sumW = rows.reduce((a, r) => a + r.doc.weight, 0), earned = rows.reduce((a, r) => a + r.earned, 0)
  const approved = bd.statements.find((s) => s.status === 'approved')
  const noWeight = docs.filter((d) => d.status !== 'superseded' && !(d.weight > 0)).length
  const canWeight = manage || (bd.canWrite && !c.locked)
  const steps = stepShares(c.credits)
  const groups = groupBy(rows, (r) => canonDiscipline(r.doc.discipline, r.doc.docNo))
  const [msg, setMsg] = useState('')

  const setLock = async () => {
    if (!window.confirm(c.locked ? 'قفل ساختار شکست باز شود؟ مشاور دوباره می‌تواند وزن مدارک را تغییر دهد.' : 'ساختار شکست قفل شود؟ از این پس فقط مدیر پروژه می‌تواند وزن یا فهرست مدارک را تغییر دهد.')) return
    setMsg((await bd.saveContract({ ...c, locked: !c.locked })) ?? '')
  }
  const excel = () => void xlsxDownload(rows.map((r, i) => ({
    'ردیف': i + 1, 'شماره مدرک': r.doc.docNo, 'عنوان': r.doc.title, 'رشته': canonDiscipline(r.doc.discipline, r.doc.docNo), 'وزن': r.doc.weight, 'سهم از قرارداد (٪)': +(r.share * 100).toFixed(4), 'مبلغ (ریال)': r.amount,
    ...Object.fromEntries(steps.map((s) => [`${s.label} — ${s.add}٪`, Math.round((r.amount * s.add) / 100)])), 'پیشرفت (٪)': Math.round(r.pct * 100), 'کارکرد تا امروز (ریال)': r.earned,
  })), 'ساختار شکست', `ساختار شکست قرارداد طراحی پایه ${c.contractNo}.xlsx`)

  return (
    <div style={{ display: 'grid', gap: 12 }}>
      {edit || !bd.contract
        ? manage ? <ContractForm key={projectId} value={c} onClose={bd.contract ? () => setEdit(false) : undefined} />
          : <div className="im-card im-empty" style={{ padding: 26 }}>قرارداد مشاور طراحی پایه هنوز ثبت نشده است. ثبت آن با مدیر پروژه است.</div>
        : (
          <section className="im-card bd-terms">
            <header>
              <FileText size={18} aria-hidden /><div><h2>{c.title || 'قرارداد خدمات طراحی پایه'}</h2><p>{c.consultant || 'نام مشاور ثبت نشده'}{c.contractNo ? ` · شمارهٔ ${c.contractNo}` : ''}</p></div>
              {c.locked && <span className="bd-lock"><Lock size={12} aria-hidden /> ساختار شکست قفل است</span>}
              {manage && <span className="bd-acts"><button type="button" className="im-btn im-btn-sm" onClick={() => void setLock()}>{c.locked ? <LockOpen size={13} /> : <Lock size={13} />} {c.locked ? 'باز کردن قفل' : 'قفل ساختار شکست'}</button><button type="button" className="im-btn im-btn-sm im-btn-primary" onClick={() => setEdit(true)}><Pencil size={13} /> ویرایش قرارداد</button></span>}
            </header>
            <dl>
              <div><dt>تاریخ عقد</dt><dd>{day(c.signedOn)}</dd></div><div><dt>شروع</dt><dd>{day(c.startOn)}</dd></div><div><dt>پایان</dt><dd>{day(c.endOn)}</dd></div>
              <div><dt>پیش‌پرداخت (ریال)</dt><dd>{c.advanceAmount ? rial(c.advanceAmount) : '—'}</dd></div>
              {DEDUCT.map((d) => <div key={d.k}><dt>{d.label}</dt><dd>{fa(c[d.k], 2)}٪</dd></div>)}
            </dl>
            {DEDUCT.every((d) => !c[d.k]) && <p className="bd-note">درصد کسور و ارزش افزوده صفر است؛ اگر قرارداد کسور دارد، در «ویرایش قرارداد» وارد کنید تا در صورت‌وضعیت بیاید.</p>}
            {c.note && <p className="im-helper" style={{ margin: 0 }}>{c.note}</p>}
          </section>
        )}
      {msg && <p className="ex-bad" role="alert" style={{ margin: 0 }}>{msg}</p>}

      {bd.contract && <>
        <div className="fn-kpis">
          <KpiCard i={0} label="مبلغ کل قرارداد (ریال)" value={rial(c.amount)} sub={`${fa(rows.length)} مدرک وزن‌دار`} />
          <KpiCard i={1} label="کارکرد تا امروز (ریال)" value={rial(earned)} sub={c.amount > 0 ? `${pct(earned / c.amount, 1)} قرارداد` : undefined} tone="good" />
          <KpiCard i={2} label="تأییدشده در صورت‌وضعیت‌ها (ریال)" value={rial(approved?.totals.cum ?? 0)} sub={approved ? `تا ${jalaliText(approved.cutoff)}` : 'هنوز صورت‌وضعیتی تأیید نشده'} />
          <KpiCard i={3} label="آمادهٔ صورت‌وضعیت بعدی (ریال)" value={rial(earned - (approved?.totals.cum ?? 0))} sub="کارکرد امروز منهای تأییدشده" tone="warn" />
        </div>

        <Section title="ساختار شکست قرارداد" hint="مبلغ هر مدرک = سهم وزن آن از مبلغ کل؛ مبلغ هر مدرک با رسیدن به هر مرحله به همان نسبت پرداخت می‌شود." flush
          action={<button type="button" className="im-btn im-btn-sm" disabled={!rows.length} onClick={excel}><FileSpreadsheet size={13} /> اکسل</button>}>
          <div className="bd-steps" aria-label="مراحل پرداخت هر مدرک">
            {steps.map((s) => <div key={s.key} style={{ flexGrow: Math.max(s.add, 8) }}><small>{s.label}</small><b>{fa(s.add, 1)}٪</b><span>تجمعی {fa(s.cum, 1)}٪</span></div>)}
          </div>
          {noWeight > 0 && <p className="bd-note">{fa(noWeight)} مدرک وزن ندارد و در مبلغ قرارداد سهمی نمی‌گیرد.</p>}
          {!rows.length ? <div className="im-empty" style={{ padding: 24 }}>مدرک وزن‌داری نیست. در «فهرست مدارک» مدارک را با وزن وارد کنید.</div> : (
            <div className="fn-tbl-wrap"><table className="ex-lines bd-table">
              <thead><tr><th>شماره</th><th>عنوان</th><th className="n">وزن</th><th className="n">سهم</th><th className="n">مبلغ (ریال)</th>{steps.map((s) => <th key={s.key} className="n" title={`مبلغ این مرحله: ${fa(s.add, 1)}٪ از مبلغ مدرک`}>{s.label}</th>)}<th className="n">پیشرفت</th><th className="n">کارکرد تا امروز</th></tr></thead>
              <tbody>
                {groups.map(([g, list]) => {
                  const open = !shut.has(g), sum = (f: (r: (typeof rows)[number]) => number) => list.reduce((a, r) => a + f(r), 0), amt = sum((r) => r.amount)
                  return (
                    <Fragment key={g}>
                      <tr className="g" {...pressable(() => setShut((s) => { const x = new Set(s); if (x.has(g)) x.delete(g); else x.add(g); return x }), { row: true })}>
                        <td colSpan={2}>{open ? <ChevronDown size={13} aria-hidden /> : <ChevronLeft size={13} aria-hidden />} {g} <small className="sub" style={{ display: 'inline' }}>({fa(list.length)} مدرک)</small></td>
                        <td className="n">{fa(sum((r) => r.doc.weight), 3)}</td><td className="n">{pct(sum((r) => r.share), 2)}</td><td className="n">{rial(amt)}</td>
                        {steps.map((s) => <td key={s.key} className="n">{rial(sum((r) => (r.amount * s.add) / 100))}</td>)}
                        <td className="n">{amt ? pct(sum((r) => r.earned) / amt, 0) : '—'}</td><td className="n">{rial(sum((r) => r.earned))}</td>
                      </tr>
                      {open && list.map((r) => (
                        <tr key={r.doc.id}>
                          <td dir="ltr" className="fn-code">{r.doc.docNo}</td><td className="t">{r.doc.title}</td>
                          <td className="n">{canWeight ? <NumInput className="bd-weight" value={r.doc.weight} decimals={4} label={`وزن ${r.doc.docNo}`} onCommit={(v) => { if (v >= 0) void epc.saveEngDoc({ ...r.doc, weight: v }) }} /> : fa(r.doc.weight, 3)}</td>
                          <td className="n">{pct(r.share, 2)}</td><td className="n"><b>{rial(r.amount)}</b></td>
                          {steps.map((s) => <td key={s.key} className={`n${r.pct * 100 >= s.cum - 1e-9 && s.cum > 0 ? ' bd-done' : ''}`}>{rial((r.amount * s.add) / 100)}</td>)}
                          <td className="n">{pct(r.pct, 0)}</td><td className="n">{rial(r.earned)}</td>
                        </tr>
                      ))}
                    </Fragment>
                  )
                })}
              </tbody>
              <tfoot><tr><td colSpan={2}>جمع قرارداد</td><td className="n">{fa(sumW, 3)}</td><td className="n">{pct(1, 0)}</td><td className="n">{rial(c.amount)}</td>{steps.map((s) => <td key={s.key} className="n">{rial((c.amount * s.add) / 100)}</td>)}<td className="n">{c.amount ? pct(earned / c.amount, 1) : '—'}</td><td className="n">{rial(earned)}</td></tr></tfoot>
            </table></div>
          )}
        </Section>
      </>}
    </div>
  )
}

function ContractForm({ value, onClose }: { value: BdContract; onClose?: () => void }) {
  const save = useBdStore((s) => s.saveContract)
  const consultantOf = useMasterDataStore((s) => s.projects.find((p) => p.id === value.projectId)?.officialName ?? '')
  const [f, setF] = useState(value)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  useEffect(() => setF(value), [value.projectId]) // eslint-disable-line react-hooks/exhaustive-deps
  const bad = creditsError(f.credits) || (f.advPct > 0 && !(f.advanceAmount > 0) ? 'برای کسر پیش‌پرداخت، مبلغ پیش‌پرداخت را هم وارد کنید.' : '')
  const go = async () => { setBusy(true); const e = await save(f); setBusy(false); if (e) setErr(e); else onClose?.() }
  const text = (k: 'contractNo' | 'title' | 'consultant', label: string, w = 220) => <label className="ex-lab" style={{ flex: `1 1 ${w}px` }}>{label}<input value={f[k]} dir="auto" onChange={(e) => setF({ ...f, [k]: e.target.value })} /></label>
  const date = (k: 'signedOn' | 'startOn' | 'endOn', label: string) => <label className="ex-lab">{label}<JalaliDateInput value={f[k] ?? ''} onChange={(v) => setF({ ...f, [k]: v || null })} /></label>
  const num = (v: number, set: (n: number) => void, label: string, decimals = 2) => <label className="ex-lab">{label}<NumInput className="bd-num" value={v} decimals={decimals} label={label} onCommit={set} /></label>
  return (
    <section className="im-card bd-form">
      <h2>{onClose ? 'ویرایش قرارداد مشاور طراحی پایه' : 'ثبت قرارداد مشاور طراحی پایه'}</h2>
      {consultantOf && <p className="im-helper" style={{ margin: 0 }}>پروژه: {consultantOf}</p>}
      <div className="bd-row">{text('contractNo', 'شمارهٔ قرارداد', 130)}{text('title', 'موضوع قرارداد', 280)}{text('consultant', 'مشاور طراحی پایه')}</div>
      <div className="bd-row">{num(f.amount, (n) => setF((x) => ({ ...x, amount: Math.max(0, Math.round(n)) })), 'مبلغ کل قرارداد (ریال)', 0)}{date('signedOn', 'تاریخ عقد')}{date('startOn', 'شروع')}{date('endOn', 'پایان')}</div>
      {f.amount > 0 && <p className="im-helper" style={{ margin: 0 }}>{rial(f.amount)} ریال</p>}
      <fieldset><legend>درصد پرداخت هر مدرک در هر مرحله (تجمعی)</legend>
        <div className="bd-row">{STAGES.map((s) => <Fragment key={s.k}>{num(f.credits[s.k], (n) => setF((x) => ({ ...x, credits: { ...x.credits, [s.k]: n } })), s.label)}</Fragment>)}</div>
        <p className="im-helper" style={{ margin: 0 }}>پیشرفت طراحی پایه هم با همین درصدها حساب می‌شود. «ردشده» اعتبار همان ارسال را برمی‌دارد و تا نسخهٔ مهرشدهٔ AFD بارگذاری نشود، مدرک تأییدشده در حد «تأیید با ملاحظات» می‌ماند.</p>
      </fieldset>
      <fieldset><legend>پیش‌پرداخت، کسور و ارزش افزوده (٪ از مبلغ هر صورت‌وضعیت)</legend>
        <div className="bd-row">{num(f.advanceAmount, (n) => setF((x) => ({ ...x, advanceAmount: Math.max(0, Math.round(n)) })), 'مبلغ پیش‌پرداخت (ریال)', 0)}{DEDUCT.map((d) => <Fragment key={d.k}>{num(f[d.k], (n) => setF((x) => ({ ...x, [d.k]: n })), d.label)}</Fragment>)}</div>
        <p className="im-helper" style={{ margin: 0 }}>درصدها را از متن قرارداد وارد کنید؛ سامانه هیچ درصدی را پیش‌فرض نمی‌گیرد.</p>
      </fieldset>
      <label className="ex-lab">توضیح<input value={f.note} dir="auto" onChange={(e) => setF({ ...f, note: e.target.value })} /></label>
      {(bad || err) && <p className="ex-bad" role="alert" style={{ margin: 0 }}>{bad || err}</p>}
      <div style={{ display: 'flex', gap: 8 }}>
        <button type="button" className="im-btn im-btn-primary im-btn-sm" disabled={busy || !!bad || !(f.amount > 0)} onClick={() => void go()}><Save size={13} /> ذخیرهٔ قرارداد</button>
        {onClose && <button type="button" className="im-btn im-btn-sm" onClick={onClose}><X size={13} /> انصراف</button>}
      </div>
    </section>
  )
}
