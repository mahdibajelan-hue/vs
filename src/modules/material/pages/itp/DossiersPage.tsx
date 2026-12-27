import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, Check, FolderPlus, Library } from 'lucide-react'
import { Chip, DataTable, KpiCard, Section, fmtD, type Col } from '../../../finance/components/fn'
import { useMaterialModel, type MaterialModel } from '../../lib/control/useMaterialModel'
import { goodsText } from '../../lib/control/employer'
import { useMasterDataStore } from '../../../masterdata/store/useMasterDataStore'
import { rpc, useDossiers, useSetup, useTemplates, type Setup } from '../../lib/itp/api'
import { askedDossier, openDossier, takeNewFile, type NewFile } from '../../lib/itp/place'
import { ITP_FA, VISIT_FA, joinPlans, type DossierRow, type Template } from '../../lib/itp/model'
import { Field, Sheet, fa } from '../../components/itp/bits'
import { DossierPage } from './DossierPage'
import type { MatTab } from '../../lib/control/nav'

type Flt = 'all' | 'visit' | 'ncr' | 'release' | 'book'
const Meter = ({ v, label }: { v: number; label: string }) => <span className="qd-meter" role="img" aria-label={label}><i style={{ width: `${Math.min(100, v)}%` }} /></span>

/** Every piece of goods with a quality file, and the way into one. */
export function DossiersPage({ projectId, onGo }: { projectId: string; onGo: (t: MatTab, s?: string) => void }) {
  const m = useMaterialModel(projectId), { data: setup, reload: reSetup } = useSetup(projectId)
  const { data: rows, loading, error, reload } = useDossiers(projectId)
  const [openId, setOpenId] = useState<string | null>(askedDossier)
  const [flt, setFlt] = useState<Flt>('all'), [q, setQ] = useState(''), [make, setMake] = useState<NewFile | null>(null)
  // the open file is in the address: a copied link and the back button bring it again
  const show = (id: string | null) => { setOpenId(id); openDossier(id) }
  useEffect(() => () => { if (askedDossier()) openDossier(null) }, [])
  // asked for on the page of an order or of the library
  useEffect(() => { const x = takeNewFile(); if (x) { openDossier(null); setOpenId(null); setMake(x) } }, [])
  const live = rows.filter((d) => d.status === 'open')
  const is: Record<Flt, (d: DossierRow) => boolean> = { all: () => true, visit: (d) => !!d.visit || !!d.waiver, ncr: (d) => d.ncr + d.comments > 0, release: (d) => d.controlled && d.released < d.qty && d.passed === d.stations && d.stations > 0, book: (d) => d.released >= d.qty && !d.book_locked }
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const shown = rows.filter((d) => is[flt](d)).filter((d) => { const s = [d.code, d.title, d.serial, d.heat_no, d.manufacturer, d.po_number, d.current].join(' ').toLowerCase(); return words.every((w) => s.includes(w)) })
  if (openId) return <DossierPage key={openId} id={openId} projectId={projectId} onBack={() => { show(null); void reload() }} />
  const canMake = setup?.can_make !== false
  const cols: Col<DossierRow>[] = [
    { key: 'c', label: 'پرونده', render: (d) => <><b dir="ltr">{d.code}</b><span className="sub">سفارش {d.po_number}</span></>, sort: (d) => d.code },
    { key: 't', label: 'کالا', render: (d) => <><span className="strong" dir="auto">{d.title}</span><span className="sub">{[d.manufacturer, d.serial && `سریال ${d.serial}`, `${fa(d.qty)} ${d.unit}`].filter(Boolean).join(' · ')}</span></>, sort: (d) => d.title },
    { key: 's', label: 'ایستگاه‌ها', render: (d) => (d.controlled ? <><span>{fa(d.passed)} از {fa(d.stations)}</span><Meter v={(d.passed / Math.max(1, d.stations)) * 100} label={`${d.passed} از ${d.stations}`} />{d.current && <span className="sub" dir="auto">{d.current}</span>}</> : <Chip tone={d.itp_wait ? ITP_FA[d.itp_wait].tone : 'bad'}>{d.itp_wait ? `ITP: ${ITP_FA[d.itp_wait].label}` : 'بدون ITP'}</Chip>), sort: (d) => d.passed / Math.max(1, d.stations) },
    { key: 'v', label: 'در جریان', render: (d) => (d.status === 'cancelled' ? <Chip>لغو شده</Chip> : d.visit ? <><Chip tone={VISIT_FA[d.visit.status].tone}>{VISIT_FA[d.visit.status].label}</Chip><span className="sub"><bdi dir="ltr">{d.visit.no}</bdi>{d.visit.on ? ` · ${fmtD(d.visit.on)}` : ''}</span></> : d.waiver ? <Chip tone="warn">Waiver {d.waiver === 'requested' ? 'نزد مشاور' : 'نزد مدیر پروژه'}</Chip> : d.release_wait ? <Chip tone="warn">Release Note نزد مشاور</Chip> : '—') },
    { key: 'n', label: 'مغایرت باز', render: (d) => (d.ncr + d.comments ? <>{d.ncr > 0 && <Chip tone="bad">{fa(d.ncr)} NCR</Chip>}{d.comments > 0 && <span className="sub">{fa(d.comments)} کامنت</span>}</> : '—'), sort: (d) => d.ncr * 100 + d.comments },
    { key: 'r', label: 'ترخیص', render: (d) => (d.released ? `${fa(d.released)} از ${fa(d.qty)}` : '—'), sort: (d) => d.released / d.qty },
    { key: 'b', label: 'Final Book', render: (d) => <>{d.book_locked ? <Chip tone="good">تحویل شد</Chip> : <><span>{fa(d.book)}٪</span><Meter v={d.book} label={`${d.book}٪`} /></>}</>, sort: (d) => d.book },
  ]
  const n = (f: Flt) => live.filter(is[f]).length
  return (
    <>
      {rows.length > 0 && <div className="fn-kpis">
        <KpiCard label="پروندهٔ کالا" value={fa(live.length)} sub={`${fa(live.filter((d) => !d.controlled).length)} بدون ITP مصوب`} />
        <KpiCard label="بازرسی یا Waiver در جریان" value={fa(n('visit'))} tone={n('visit') ? 'warn' : 'neutral'} onClick={() => setFlt('visit')} />
        <KpiCard label="با NCR یا کامنت باز" value={fa(n('ncr'))} tone={n('ncr') ? 'bad' : 'good'} onClick={() => setFlt('ncr')} />
        <KpiCard label="آمادهٔ ترخیص" value={fa(n('release'))} tone={n('release') ? 'good' : 'neutral'} onClick={() => setFlt('release')} />
      </div>}
      <Section title="پروندهٔ فنی و کیفی کالاها" hint="هر ردیف سفارش، یا هر شمارهٔ سریال، یک پرونده از ITP تا Final Book دارد." flush
        action={<div className="qd-acts"><button className="im-btn im-btn-sm" onClick={() => onGo('make', 'templates')}><Library size={14} /> کتابخانهٔ ITP</button>{canMake && <button className="im-btn im-btn-primary im-btn-sm" onClick={() => setMake({})}><FolderPlus size={14} /> پروندهٔ جدید</button>}</div>}>
        {setup && <SetupLine s={setup} fresh={!rows.length} onGo={onGo} />}
        <div className="mt-filters qd-pad"><div className="mt-pills" role="group" aria-label="صافی">{([['all', 'همه'], ['visit', 'در جریان'], ['ncr', 'مغایرت باز'], ['release', 'آمادهٔ ترخیص'], ['book', 'تکمیل Final Book']] as [Flt, string][]).map(([k, l]) => <button key={k} className={`mt-pill${flt === k ? ' on' : ''}`} aria-pressed={flt === k} onClick={() => setFlt(k)}>{l}</button>)}</div><input type="search" placeholder="کالا، سریال، ذوب، سازنده یا سفارش" aria-label="جست‌وجو" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        {error && <p className="mt-warn-line qd-pad" role="alert">{error}</p>}
        <DataTable cols={cols} rows={shown} rowKey={(d) => d.id} onRow={(d) => show(d.id)} empty={loading ? 'در حال خواندن…' : rows.length ? 'موردی با این صافی نیست.' : canMake ? 'هنوز پرونده‌ای نیست. «پروندهٔ جدید» را بزنید، سفارش و کالا را انتخاب کنید و الگوی ITP آن را بردارید.' : 'هنوز پرونده‌ای نیست. نقش شما در این پروژه اجازهٔ تشکیل پرونده ندارد.'} />
      </Section>
      {make && <NewDossier projectId={projectId} m={m} rows={rows} start={make} onGo={onGo} onClose={(id) => { setMake(null); void reSetup(); if (id) show(id); else void reload() }} />}
    </>
  )
}

/** The four things the way of the goods stands on; each missing one with the page where it is made. */
function SetupLine({ s, fresh, onGo }: { s: Setup; fresh: boolean; onGo: (t: MatTab, s?: string) => void }) {
  const people = (x: string[]) => x.slice(0, 2).join('، ') + (x.length > 2 ? ` و ${fa(x.length - 2)} نفر دیگر` : '')
  const lack = [!s.contractor.length && 'پیمانکار', !s.consultant.length && 'مشاور', !s.employer.length && 'کارفرما', !s.manager.length && 'مدیر پروژه (برای Waiver، در تیم پروژه)'].filter(Boolean) as string[]
  const steps: { ok: boolean; t: string; d: string; b: string; go: [MatTab, string] }[] = [
    { ok: s.orders > 0, t: 'سفارش خرید', d: s.orders ? `${fa(s.orders)} سفارش دارای قلم` : 'هر پرونده روی یک قلم سفارش ساخته می‌شود؛ هنوز سفارشی با قلم ثبت نشده است.', b: 'سفارش‌های خرید', go: ['packages', 'orders'] },
    { ok: s.templates > 0, t: 'الگوی مصوب ITP', d: `${fa(s.templates)} الگوی مصوب${s.drafts ? `؛ ${fa(s.drafts)} پیش‌نویس منتظر تصویب` : ''}`, b: s.drafts && !s.templates ? 'تصویب پیش‌نویس‌ها' : 'کتابخانهٔ ITP', go: ['make', 'templates'] },
    { ok: !lack.length, t: 'نقش افراد', d: lack.length ? `تعیین نشده: ${lack.join('، ')}` : `پیمانکار: ${people(s.contractor)} · مشاور: ${people(s.consultant)} · کارفرما: ${people(s.employer)}`, b: 'نقش‌ها و دسترسی', go: ['settings', 'roles'] },
    { ok: s.inspectors > 0, t: 'بازرس شخص ثالث', d: `${s.inspectors ? `${fa(s.inspectors)} بازرس فعال` : 'برای بازدید ایستگاه‌ها دست‌کم یک بازرس لازم است'} · در این پروژه بازرس را ${s.tpi === 'consultant' ? 'مشاور' : 'پیمانکار'} می‌گیرد`, b: 'بازرسان', go: ['make', 'inspectors'] },
  ]
  if (!fresh && steps.every((x) => x.ok)) return null
  return <ol className="qd-setup" aria-label="پیش‌نیازهای پروندهٔ کالا">{steps.map((x) => <li key={x.t} className={x.ok ? 'ok' : 'no'}>{x.ok ? <Check size={15} aria-label="آماده" /> : <AlertTriangle size={15} aria-label="ناقص" />}<div><b>{x.t}</b><p>{x.d}</p></div><button type="button" className="im-btn im-btn-sm" onClick={() => onGo(...x.go)}>{x.b}</button></li>)}</ol>
}

function NewDossier({ projectId, m, rows, start, onGo, onClose }: { projectId: string; m: MaterialModel; rows: DossierRow[]; start: NewFile; onGo: (t: MatTab, s?: string) => void; onClose: (id?: string) => void }) {
  const { data: templates, loading } = useTemplates(), orgs = useMasterDataStore((s) => s.organizations)
  const [po, setPo] = useState(''), [mat, setMat] = useState(''), [bySerial, setBySerial] = useState(false), [serials, setSerials] = useState(''), [qty, setQty] = useState(''), [tpl, setTpl] = useState(start.tpl ?? ''), [tpl2, setTpl2] = useState(''), [maker, setMaker] = useState(''), [heat, setHeat] = useState(''), [title, setTitle] = useState('')
  const mats = useMemo(() => new Map(m.materials.map((x) => [x.id, x])), [m.materials])
  const orders = m.data.purchaseOrders.filter((p) => p.status !== 'cancelled')
  const used = (p: string, x: string) => rows.filter((d) => d.status === 'open' && d.po_id === p && d.material_id === x).reduce((a, d) => a + d.qty, 0)
  const linesOf = (o: string) => [...new Set(m.data.poLines.filter((l) => l.poId === o).map((l) => l.materialId))].map((id) => ({ id, ordered: m.data.poLines.filter((l) => l.poId === o && l.materialId === id).reduce((a, l) => a + l.quantityOrdered, 0) })).map((l) => ({ ...l, left: l.ordered - used(o, l.id) }))
  const lines = linesOf(po)
  const line = lines.find((l) => l.id === mat), nos = [...new Set(serials.split(/[\n,،]+/).map((s) => s.trim()).filter(Boolean))]
  const amount = Number(qty.replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776))) || 0
  const over = !!line && (bySerial ? nos.length : amount) > line.left
  const pick = (id: string, o = po) => { setMat(id); const l = linesOf(o).find((x) => x.id === id), g = mats.get(id); setQty(l ? String(l.left) : ''); setTitle([g?.description, g?.size].filter(Boolean).join(' ')) }
  const pickPo = (id: string) => { setPo(id); setMat(''); const o = orders.find((x) => x.id === id); setMaker(orgs.find((x) => x.id === o?.supplierOrgId)?.name ?? '') }
  // the order and the goods named by the page of the order
  useEffect(() => { if (start.po) { pickPo(start.po); if (start.mat) pick(start.mat, start.po) } }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const approved = templates.filter((t) => t.status === 'approved'), drafts = templates.filter((t) => t.status === 'draft').length
  const names = (skip: string) => approved.filter((t) => t.id !== skip).map((t) => <option key={t.id} value={t.id}>{[t.title, t.maker, t.code, `Rev ${t.rev}`].filter(Boolean).join(' · ')}</option>)
  const save = async () => {
    let points: Template['points']
    if (tpl && tpl2) {
      const two = await Promise.all([tpl, tpl2].map((id) => rpc<Template>('mtl_itp_template_get', { p_id: id }, 'خواندن الگو')))
      if (!two[0].ok || !two[1].ok) return false
      points = joinPlans(two[0].data.points ?? [], two[1].data.points ?? [])
    }
    const r = await rpc<string>('mtl_dossier_open', { p_project: projectId, p: { po_id: po, material_id: mat, qty: bySerial ? null : amount, serials: bySerial ? nos : [], title, manufacturer: maker, heat_no: heat, template_id: tpl || null, ...(points ? { points } : {}) } }, 'تشکیل پرونده')
    if (r.ok) onClose(bySerial && nos.length > 1 ? undefined : r.data)
    return false
  }
  return (
    <Sheet title="تشکیل پروندهٔ کالا" subtitle="از همین پرونده بازرسی، NCR، ترخیص و Final Book کالا اداره می‌شود" submitLabel={bySerial && nos.length > 1 ? `تشکیل ${fa(nos.length)} پرونده` : 'تشکیل پرونده'} disabled={!po || !mat || over || (bySerial ? !nos.length : !(amount > 0))} onClose={() => onClose()}
      onSubmit={save}>
      {!orders.length && <p className="mt-warn-line">هنوز سفارش خریدی در این پروژه ثبت نشده است و پرونده بدون قلم سفارش ساخته نمی‌شود. <button type="button" className="mt-linkbtn" onClick={() => onGo('packages', 'orders')}>ثبت سفارش خرید</button></p>}
      <div className="fn-form-grid">
        <Field label="سفارش خرید" required><select value={po} disabled={!orders.length} onChange={(e) => pickPo(e.target.value)} aria-label="سفارش خرید"><option value="">انتخاب کنید</option>{orders.map((o) => <option key={o.id} value={o.id}>{o.poNumber}</option>)}</select></Field>
        <Field label="کالا" required hint={line ? `${fa(line.left)} از ${fa(line.ordered)} ${mats.get(mat)?.unit ?? ''} هنوز پرونده ندارد` : undefined}><select value={mat} disabled={!po} onChange={(e) => pick(e.target.value)} aria-label="کالا"><option value="">{po && !lines.length ? 'این سفارش قلمی ندارد' : 'انتخاب کنید'}</option>{lines.map((l) => { const g = mats.get(l.id); return <option key={l.id} value={l.id} disabled={l.left <= 0}>{[g?.materialCode, g?.description, goodsText(g)].filter(Boolean).join(' · ')}{l.left <= 0 ? ' (پرونده دارد)' : ''}</option> })}</select></Field>
        <Field label="عنوان کالا در پرونده" span><input dir="auto" value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
        <div className="im-field" style={{ gridColumn: '1 / -1' }}><div className="im-seg" role="radiogroup" aria-label="واحد پرونده"><button type="button" role="radio" aria-checked={!bySerial} className={!bySerial ? 'on' : ''} onClick={() => setBySerial(false)}>یک پرونده برای کل مقدار</button><button type="button" role="radio" aria-checked={bySerial} className={bySerial ? 'on' : ''} onClick={() => setBySerial(true)}>یک پرونده برای هر سریال یا Tag</button></div></div>
        {bySerial ? <Field label="شماره‌های سریال یا Tag" required span hint={`هر شماره در یک سطر؛ ${fa(nos.length)} شماره`} error={over ? 'تعداد شماره‌ها از مقدار باقی‌ماندهٔ سفارش بیشتر است' : undefined}><textarea rows={3} dir="ltr" value={serials} onChange={(e) => setSerials(e.target.value)} /></Field>
          : <Field label="مقدار" required error={over ? 'از مقدار باقی‌ماندهٔ سفارش بیشتر است' : undefined}><input inputMode="decimal" dir="ltr" value={qty} onChange={(e) => setQty(e.target.value)} /></Field>}
        <Field label="سازنده"><input dir="auto" value={maker} onChange={(e) => setMaker(e.target.value)} /></Field>
        <Field label="شمارهٔ ذوب یا بچ"><input dir="ltr" value={heat} onChange={(e) => setHeat(e.target.value)} /></Field>
        <Field label="الگوی ITP" span hint={approved.length ? 'ایستگاه‌ها از الگو کپی می‌شود و پیش از تصویب برای همین کالا قابل اصلاح است.' : loading ? undefined : <>هنوز الگوی مصوبی نیست{drafts > 0 && `؛ ${fa(drafts)} پیش‌نویس در کتابخانه منتظر تصویب است`}. <button type="button" className="mt-linkbtn" onClick={() => onGo('make', 'templates')}>رفتن به کتابخانه</button> یا پس از تشکیل پرونده، فایل Excel همین کالا را وارد کنید.</>}><select value={tpl} onChange={(e) => { setTpl(e.target.value); if (!e.target.value || e.target.value === tpl2) setTpl2('') }} aria-label="الگوی ITP"><option value="">بدون الگو</option>{names('')}</select></Field>
        {tpl && approved.length > 1 && <Field label="الگوی دوم (اختیاری)" span hint="مثلاً QCP پوشش پس از QCP ساخت همان لوله؛ مرحله‌های آن پس از مرحله‌های الگوی اول باز می‌شود."><select value={tpl2} onChange={(e) => setTpl2(e.target.value)} aria-label="الگوی دوم"><option value="">ندارد</option>{names(tpl)}</select></Field>}
      </div>
    </Sheet>
  )
}
