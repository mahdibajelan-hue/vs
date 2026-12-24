import { useMemo, useRef, useState } from 'react'
import { Download, FileUp } from 'lucide-react'
import { useMaterialStore } from '../../store/useMaterialStore'
import { useMaterialControlStore } from '../../store/useMaterialControlStore'
import { employerPayload, type EmployerPick } from '../../lib/control/employer'
import { EMPLOYER_ONLY, MTO_FIELD_LABEL_FA, buildMemory, findHeaderRow, guessColumns, matchDesign, planContract, readMto, signature, type DesignRow, type MtoField, type MtoRowIn } from '../../lib/control/mto'
import { keepDrawings } from '../../lib/control/places'
import { commodityOf, readSpecs } from '../../lib/control/specs'
import { fetchLines, fetchRevisions } from '../../lib/control/useDesign'
import { readSheets, writeMtoTemplate } from '../../lib/control/xlsx'
import { Chip, DataTable } from '../../../finance/components/fn'
import { fa } from './common'
import { missingValues } from '../../lib/control/lookups'
import { LOOKUP_LABEL_FA, type CommodityType, type Material } from '../../types'
import { ModalPortal } from '../../../../components/common/ModalPortal'

const CONTRACT_ONLY: MtoField[] = ['unitPrice', 'currency', 'fxRate']
const asDesign = (r: MtoRowIn, id: string): DesignRow => ({ id, materialCode: r.materialCode, description: r.description ?? '', size: r.size ?? '', rating: r.rating ?? '', spec: r.spec ?? '', unit: r.unit ?? '', qty: r.qty, facility: r.facility ?? '', usageLocation: r.usageLocation ?? '', pipelineNo: r.pipelineNo ?? '', tagNumber: r.tagNumber ?? '' })
type Mode = 'contract' | 'employer' | 'detail'
const TITLE: Record<Mode, string> = { contract: 'ورود گروهی MTO پیمان', employer: 'ورود گروهی کالای در تعهد کارفرما', detail: 'ورود گروهی MTO طراحی تفصیلی' }
const ABOUT: Record<Mode, string> = {
  contract: 'هر ردیف یک قلم بانک متریال می‌شود؛ محل مصرف لازم نیست. تفاوت مقدار یا قیمت قلم‌های موجود به‌صورت درخواست تغییر برای تأیید می‌آید.',
  employer: 'کالاهایی که کارفرما از انبار خود یا با خرید می‌دهد. مقدار این فهرست جدا از مقدار MTO پیمان است و به آن اضافه می‌شود؛ مقداری را که در MTO پیمان هم آمده دوباره ننویسید.',
  detail: 'ردیف‌های طراحی با محل مصرف خودشان جدا ذخیره می‌شوند و از روی مشخصات فنی به قلم‌های پیمان وصل می‌شوند؛ شمارهٔ ردیف یا کد یکسان لازم نیست.',
}
const NEW = 'new'
/** Bulk entry of an MTO. The person confirms what every column is; the contract MTO makes the items of the bank, the goods of the employer are joined to them, the design MTO is stored as its own revision. */
export function MtoImport({ projectId, mode, onClose, onMatch }: { projectId: string; mode: Mode; onClose: () => void; /** after a design import: open the matching page */ onMatch?: () => void }) {
  const all = useMaterialStore((s) => s.materials)
  const materials = useMemo(() => all.filter((m) => m.masterProjectId === projectId), [all, projectId])
  const bulkCreate = useMaterialStore((s) => s.bulkCreateMaterials)
  const cs = useMaterialControlStore()
  const [sheets, setSheets] = useState<{ name: string; rows: unknown[][] }[]>([])
  const [sheet, setSheet] = useState(0)
  const [headerRow, setHeaderRow] = useState(0)
  const [cols, setCols] = useState<(MtoField | null)[]>([])
  const [name, setName] = useState('')
  const [part, setPart] = useState('')
  const [rev, setRev] = useState('')
  const [coversAll, setCoversAll] = useState(true)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState('')
  const [error, setError] = useState('')
  const [addLists, setAddLists] = useState(true)
  /** employer: the goods chosen by hand for a row of the file */
  const [chosen, setChosen] = useState<Map<number, string>>(new Map())
  const input = useRef<HTMLInputElement>(null)

  const grid = useMemo(() => sheets[sheet]?.rows ?? [], [sheets, sheet])
  const width = useMemo(() => Math.max(0, ...grid.slice(0, 200).map((r) => r.length)), [grid])
  const forEmployer = mode === 'employer'
  const setup = (g: unknown[][], h: number) => { setHeaderRow(h); setChosen(new Map()); setCols(guessColumns(Array.from({ length: Math.max(0, ...g.slice(0, 200).map((r) => r.length)) }, (_, i) => g[h]?.[i] ?? ''), forEmployer)) }
  const pick = async (f: File | undefined) => {
    if (!f) return
    setName(f.name); setDone(''); setError('')
    try {
      const s = await readSheets(f); if (!s.length) return setError('این فایل ردیفی ندارد.')
      // the sheet whose header is understood best
      const best = s.map((x, i) => ({ i, n: guessColumns(x.rows[findHeaderRow(x.rows, forEmployer)] ?? [], forEmployer).filter(Boolean).length })).sort((a, b) => b.n - a.n)[0].i
      setSheets(s); setSheet(best); setup(s[best].rows, findHeaderRow(s[best].rows, forEmployer))
    } catch { setError('فایل خوانده نشد؛ باید اکسل یا CSV باشد.') }
    if (input.current) input.current.value = ''
  }
  const has = (k: MtoField) => cols.includes(k)
  const need = [!has('qty') && 'مقدار', !has('description') && !has('materialCode') && 'شرح یا کد کالا', !has('unit') && 'واحد'].filter(Boolean) as string[]
  const read = useMemo(() => (grid.length && !need.length ? readMto(grid, headerRow, cols) : null), [grid, headerRow, cols]) // eslint-disable-line react-hooks/exhaustive-deps
  const plan = useMemo(() => (read && mode === 'contract' ? planContract(materials, read.rows) : null), [read, materials, mode])
  const noFx = mode === 'contract' && read ? read.rows.filter((r) => r.currency && r.currency !== 'IRR' && !r.fxRate).length : 0
  const byId = useMemo(() => new Map(materials.map((m) => [m.id, m])), [materials])
  // the goods of the employer: joined to the bank by what they are; what is not clear is asked
  const joined = useMemo(() => {
    if (!read || mode !== 'employer') return null
    const rows = read.rows.filter((r) => r.qty > 0), match = matchDesign(rows.map((r) => asDesign(r, String(r.rowNo))), materials)
    return rows.map((r) => { const m = match.get(String(r.rowNo))!; return { r, auto: m.links[0]?.materialId ?? (m.candidates.length ? '' : NEW), factor: m.links[0]?.factor ?? 1, candidates: m.candidates } })
  }, [read, materials, mode])
  const choice = (x: NonNullable<typeof joined>[number]) => chosen.get(x.r.rowNo) ?? x.auto
  const waiting = joined?.filter((x) => !choice(x)).length ?? 0
  const alsoContract = joined?.filter((x) => (byId.get(choice(x))?.contractQty ?? 0) > 0).length ?? 0
  const errors = [...(read?.errors ?? []), ...(plan?.errors ?? []), ...(mode === 'employer' ? read?.rows.filter((r) => !(r.qty > 0)).map((r) => ({ row: r.rowNo, message: 'مقدار صفر است' })) ?? [] : [])].sort((a, b) => a.row - b.row)
  const newValues = useMemo(() => (read ? ([['facility', read.rows.map((r) => r.facility)], ['area', read.rows.map((r) => r.area)], ['front', read.rows.map((r) => r.front)], ['usage', read.rows.map((r) => r.usageLocation)], ['pipeline', read.rows.map((r) => r.pipelineNo)]] as const).map(([k, v]) => [k, missingValues(cs.lookups, projectId, k, v)] as const).filter(([, v]) => v.length) : []), [read, cs.lookups, projectId])
  const fields = (Object.keys(MTO_FIELD_LABEL_FA) as MtoField[]).filter((k) => (mode === 'contract' || !CONTRACT_ONLY.includes(k)) && (forEmployer || !EMPLOYER_ONLY.includes(k)))
  const sample = (c: number) => grid.slice(headerRow + 1, headerRow + 40).map((r) => String(r[c] ?? '').trim()).filter(Boolean).slice(0, 2).join(' ، ')

  const applyContract = async () => {
    if (!plan) return
    const news: Partial<Material>[] = plan.create.map((r) => {
      const g = cs.groups.find((x) => x.code === r.groupCode || x.title === r.groupCode)
      return { lineNo: r.lineNo || undefined, materialCode: r.materialCode, description: r.description ?? '', commodityType: commodityOf(readSpecs(r).type) as CommodityType, spec: r.spec ?? '', size: r.size ?? '', rating: r.rating ?? '', unit: r.unit || g?.defaultUnit || '', unitPrice: r.unitPrice ?? 0, currency: r.currency || 'IRR', fxRate: r.fxRate ?? 1, facility: r.facility ?? '', area: r.area ?? '', pipelineNo: r.pipelineNo ?? '', isometricNo: r.isometricNo ?? '', pidNumber: r.pidNumber ?? '', tagNumber: r.tagNumber ?? '',
        front: r.front ?? '', usageLocation: r.usageLocation ?? '', needDate: r.needDate || null, groupId: g?.id ?? null, criticality: g?.criticality ?? 'B', leadTimeDays: g?.leadTimeDays || null, contractQty: r.qty, detailStatus: 'none' as const }
    })
    for (let i = 0; i < news.length; i += 1000) if (!(await bulkCreate(projectId, news.slice(i, i + 1000)))) return setError(`ثبت کامل نشد${i ? `؛ ${fa(i)} قلم اول ثبت شده است و با ورود دوبارهٔ همین فایل تکرار نمی‌شود` : ''}.`)
    const asked = plan.changes.length ? await cs.requestChanges(plan.changes.map((c) => ({ materialId: c.material.id, field: c.field, newValue: String(c.to) })), `ورود گروهی MTO پیمان (${name})`, name) : 0
    setDone(`${fa(news.length)} قلم جدید ثبت شد${plan.changes.length ? ` و ${fa(asked)} از ${fa(plan.changes.length)} درخواست تغییر مقدار یا قیمت برای تأیید ثبت شد` : ''}.`)
    setSheets([])
  }
  const applyEmployer = async () => {
    if (!joined) return
    const picks = joined.map((x): EmployerPick => {
      const id = choice(x), g = cs.groups.find((k) => k.code === x.r.groupCode || k.title === x.r.groupCode)
      return { row: x.r, materialId: id === NEW ? null : id, factor: id === NEW ? 1 : x.candidates.find((c) => c.materialId === id)?.factor ?? x.factor, groupId: g?.id ?? null, commodity: commodityOf(readSpecs(x.r).type) }
    })
    const r = await cs.employerSave(projectId, employerPayload(picks), name)
    if (!r) return
    setDone(`${fa(r.added)} ردیف به کالای کارفرما اضافه شد${r.changed ? ` و ${fa(r.changed)} ردیف به‌روز شد` : ''}${r.goods ? `؛ ${fa(r.goods)} قلم تازه بدون مقدار پیمان در بانک متریال ساخته شد` : ''}.`)
    setSheets([])
  }
  const applyDesign = async () => {
    if (!read) return
    const rows = read.rows.map((r) => ({ ...asDesign(r, crypto.randomUUID()), src: r }))
    // what people decided on earlier revisions of this project
    const revs = await fetchRevisions(projectId)
    const before = await fetchLines(revs.filter((r) => r.status !== 'draft').map((r) => r.id))
    const old = before.filter((l) => l.state === 'linked' && l.how !== 'auto')
    const current = new Set(revs.filter((r) => r.status === 'current').map((r) => r.id))
    const at = rows.map((r) => ({ sig: signature(r), facility: r.facility, area: r.src.area ?? '', front: r.src.front ?? '', pipelineNo: r.pipelineNo, isometricNo: r.src.isometricNo ?? '', pidNumber: r.src.pidNumber ?? '', tagNumber: r.tagNumber, usageLocation: r.usageLocation }))
    const kept = keepDrawings(at, before.filter((l) => current.has(l.revisionId)))
    const match = matchDesign(rows, materials, buildMemory(old))
    const id = await cs.designImport(projectId, { part, rev, file: name, coversAll, rows: rows.map((r, i) => { const m = match.get(r.id)!; return { id: r.id, row_no: r.src.rowNo, sig: signature(r), material_code: r.materialCode, description: r.description, size: r.size, rating: r.rating, spec: r.spec, unit: r.unit, qty: r.qty, group_code: r.src.groupCode ?? '', facility: r.facility, area: r.src.area ?? '', pipeline_no: r.pipelineNo, isometric_no: at[i].isometricNo, pid_number: at[i].pidNumber, tag_number: r.tagNumber, front: r.src.front ?? '', usage_location: r.usageLocation, need_date: r.src.needDate ?? null, how: m.how, links: m.links.map((l) => ({ material_id: l.materialId, qty: l.qty, factor: l.factor })) } }) })
    if (!id) return
    const linked = rows.filter((r) => match.get(r.id)!.links.length).length
    setDone(`${fa(rows.length)} ردیف طراحی ذخیره شد؛ ${fa(linked)} ردیف خودکار به قلم‌های بانک وصل شد و ${fa(rows.length - linked)} ردیف نیازمند تصمیم است.${kept ? ` نقشهٔ ${fa(kept)} ردیف که در فایل خالی بود از ویرایش قبلی آمد.` : ''} تا نهایی کردن ویرایش، چیزی در بانک متریال تغییر نمی‌کند.`)
    setSheets([])
  }
  const apply = async () => {
    setBusy(true); setError('')
    try {
      if (addLists) for (const [k, v] of newValues) await cs.addLookups(projectId, k, [...v])
      await (mode === 'contract' ? applyContract() : mode === 'employer' ? applyEmployer() : applyDesign())
    } catch (e) { setError(`ثبت نشد: ${(e as { message?: string }).message ?? ''}`) } finally { setBusy(false) }
  }
  const title = TITLE[mode]
  const ready = !!read && read.rows.length > 0 && (mode === 'contract' ? !!plan && plan.create.length + plan.changes.length > 0 : mode === 'employer' ? !!joined?.length && waiting === 0 : rev.trim() !== '')
  return (
    <ModalPortal>
    <div className="im-overlay">
      <div className="im-modal fn-form" style={{ maxWidth: 940 }} role="dialog" aria-modal="true" aria-label={title}>
        <div className="im-modal-head"><div><div className="im-modal-title">{title}</div><p className="im-helper" style={{ margin: 0 }}>{ABOUT[mode]}</p></div><button className="im-modal-close" onClick={onClose} aria-label="بستن">✕</button></div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <input ref={input} type="file" accept=".xlsx,.xls,.csv" hidden onChange={(e) => void pick(e.target.files?.[0])} />
          <button className="im-btn im-btn-primary im-btn-sm" onClick={() => input.current?.click()}><FileUp size={14} /> انتخاب فایل</button>
          <button className="im-btn im-btn-sm" onClick={() => void writeMtoTemplate(mode)}><Download size={14} /> فایل نمونه</button>
          {name && <span className="im-helper" style={{ margin: 0 }}>{name}</span>}
        </div>
        {error && <p className="im-helper" role="alert" style={{ margin: '10px 0 0', color: 'var(--im-coral)' }}>{error}</p>}
        {done && <div className="im-card" role="status" style={{ padding: '10px 14px', marginTop: 10, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}><span style={{ flex: 1 }}>{done}</span>{mode === 'detail' && onMatch && <button className="im-btn im-btn-primary im-btn-sm" onClick={onMatch}>رفتن به تطبیق</button>}</div>}
        {grid.length > 0 && (
          <div style={{ display: 'grid', gap: 10, marginTop: 12 }}>
            <div className="mt-filters">
              {sheets.length > 1 && <label>برگه <select value={sheet} onChange={(e) => { const i = Number(e.target.value); setSheet(i); setup(sheets[i].rows, findHeaderRow(sheets[i].rows, forEmployer)) }}>{sheets.map((s, i) => <option key={s.name} value={i}>{s.name}</option>)}</select></label>}
              <label>ردیف عنوان ستون‌ها <select value={headerRow} onChange={(e) => setup(grid, Number(e.target.value))}>{grid.slice(0, 30).map((_, i) => <option key={i} value={i}>{fa(i + 1)}</option>)}</select></label>
              {mode === 'detail' && <>
                <label>بخش طراحی <input value={part} onChange={(e) => { setPart(e.target.value); setCoversAll(!e.target.value.trim()) }} placeholder="کل طراحی" style={{ width: 130 }} /></label>
                <label>ویرایش (Rev) <input value={rev} onChange={(e) => setRev(e.target.value)} placeholder="مثلاً 0" style={{ width: 80 }} aria-required /></label>
                <label title="اگر تیک نخورد، قلم‌های پیمان که در این فایل نیستند «بدون طراحی» می‌مانند."><input type="checkbox" checked={coversAll} onChange={(e) => setCoversAll(e.target.checked)} style={{ width: 'auto' }} /> فایل، طراحی کامل پروژه است (قلم پیمانی که در آن نیست، صفر حساب شود)</label>
              </>}
            </div>
            <details open={need.length > 0 || cols.filter(Boolean).length < 4}>
              <summary style={{ cursor: 'pointer', fontSize: 13 }}>ستون‌های فایل ({fa(cols.filter(Boolean).length)} از {fa(cols.length)} شناخته شد)</summary>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 8, marginTop: 8, maxHeight: 260, overflowY: 'auto' }}>
                {Array.from({ length: width }, (_, i) => (String(grid[headerRow]?.[i] ?? '').trim() || sample(i)) && (
                  <label key={i} style={{ display: 'grid', gap: 3, margin: 0, fontSize: 12 }}><span><b>{String(grid[headerRow]?.[i] ?? '').trim() || `ستون ${fa(i + 1)}`}</b> <span className="im-helper" style={{ margin: 0 }}>{sample(i).slice(0, 40)}</span></span>
                    <select value={cols[i] ?? ''} onChange={(e) => { const v = (e.target.value || null) as MtoField | null; setCols((c) => c.map((x, j) => (j === i ? v : v && v !== 'spec' && x === v ? null : x))) }}><option value="">نادیده گرفته شود</option>{fields.map((k) => <option key={k} value={k}>{MTO_FIELD_LABEL_FA[k]}</option>)}</select></label>
                ))}
              </div>
            </details>
            {need.length > 0 && <div className="mt-warn"><div>ستون «{need.join('» و «')}» پیدا نشد؛ آن را از فهرست بالا مشخص کنید.</div></div>}
            {read && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <Chip>{fa(read.rows.length)} ردیف خوانده شد</Chip>
              {plan && <><Chip tone="good">{fa(plan.create.length)} قلم جدید</Chip><Chip tone={plan.changes.length ? 'warn' : 'neutral'}>{fa(plan.changes.length)} تغییر مقدار یا قیمت برای تأیید</Chip><Chip>{fa(plan.unchanged)} بدون تغییر</Chip>{plan.missing > 0 && <Chip tone="warn">{fa(plan.missing)} قلم پیمان در این فایل نیست</Chip>}</>}
              {joined && <><Chip tone="good">{fa(joined.filter((x) => choice(x) && choice(x) !== NEW).length)} ردیف به قلم‌های بانک وصل شد</Chip><Chip>{fa(joined.filter((x) => choice(x) === NEW).length)} ردیف، قلم تازهٔ بانک</Chip>{waiting > 0 && <Chip tone="bad">{fa(waiting)} ردیف منتظر انتخاب شما</Chip>}{alsoContract > 0 && <Chip tone="warn">{fa(alsoContract)} ردیف در MTO پیمان هم مقدار دارد؛ مقدار کارفرما به آن اضافه می‌شود</Chip>}</>}
              {noFx > 0 && <Chip tone="warn">{fa(noFx)} ردیف ارزی بدون «ضریب تبدیل به ریال»؛ ارزش ریالی آن‌ها درست نمی‌شود</Chip>}
              {read.noUnit > 0 && <Chip tone="warn">{fa(read.noUnit)} ردیف بدون واحد</Chip>}
              {read.skipped > 0 && <Chip>{fa(read.skipped)} ردیف عنوان، جمع یا خالی کنار گذاشته شد</Chip>}
              {errors.length > 0 && <Chip tone="bad">{fa(errors.length)} ردیف خطادار وارد نمی‌شود</Chip>}
            </div>}
            {joined && joined.some((x) => x.candidates.length > 0 && !x.auto) && <div style={{ display: 'grid', gap: 6 }}>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}><b style={{ fontSize: 13, flex: 1 }}>این ردیف‌ها کدام قلم بانک هستند؟</b>{waiting > 0 && <button className="im-btn im-btn-sm" onClick={() => setChosen(new Map([...chosen, ...joined.filter((x) => !choice(x)).map((x) => [x.r.rowNo, NEW] as const)]))}>بقیه را قلم تازه بساز</button>}</div>
              <div style={{ maxHeight: 260, overflowY: 'auto', display: 'grid', gap: 6 }}>{joined.filter((x) => x.candidates.length > 0 && !x.auto).map((x) => (
                <label key={x.r.rowNo} className="mt-link-row" style={{ margin: 0, flexWrap: 'wrap' }}><span style={{ flex: '1 1 220px' }}><b>{x.r.description || x.r.materialCode}</b> <small>{[x.r.size, x.r.rating, x.r.spec, `${fa(x.r.qty, 2)} ${x.r.unit ?? ''}`].filter(Boolean).join(' · ')}</small></span>
                  <select value={choice(x)} onChange={(e) => setChosen(new Map(chosen).set(x.r.rowNo, e.target.value))} aria-invalid={!choice(x) || undefined} style={{ flex: '1 1 260px' }}><option value="">انتخاب کنید…</option><option value={NEW}>قلم تازه در بانک متریال</option>{x.candidates.map((c) => { const m = byId.get(c.materialId); return <option key={c.materialId} value={c.materialId} disabled={c.factor == null}>{[m?.lineNo && `ردیف ${m.lineNo}`, m?.description, m?.size, m?.facility].filter(Boolean).join(' · ')}{c.factor == null ? ' (واحد فرق دارد)' : ''}</option> })}</select></label>))}</div>
            </div>}
            {newValues.length > 0 && <div className="mt-warn" style={{ alignItems: 'center' }}><div style={{ flex: 1 }}><b>مقدارهای تازه که در فهرست‌های پایه نیستند</b><div className="im-helper" style={{ margin: 0 }}>{newValues.map(([k, v]) => `${LOOKUP_LABEL_FA[k]}: ${v.slice(0, 4).join('، ')}${v.length > 4 ? ` و ${fa(v.length - 4)} مورد دیگر` : ''}`).join(' · ')}</div></div><label style={{ margin: 0, display: 'inline-flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={addLists} onChange={(e) => setAddLists(e.target.checked)} style={{ width: 'auto' }} /> افزودن به فهرست‌ها</label></div>}
            {errors.length > 0 && <div style={{ maxHeight: 200, overflowY: 'auto' }}><DataTable rows={errors} rowKey={(e) => `${e.row}`} cols={[{ key: 'r', label: 'ردیف در فایل', render: (e) => fa(e.row) }, { key: 'm', label: 'خطا', render: (e) => e.message }]} /></div>}
          </div>
        )}
        <div className="fn-form-foot"><button className="im-btn im-btn-ghost" onClick={onClose}>بستن</button><button className="im-btn im-btn-primary" disabled={!ready || busy} title={mode === 'detail' && read && !rev.trim() ? 'شمارهٔ ویرایش را بنویسید' : undefined} onClick={() => void apply()}>{busy ? 'در حال ثبت…' : mode === 'contract' ? 'ثبت در بانک متریال' : mode === 'employer' ? 'ثبت در کالای کارفرما' : 'ذخیره و تطبیق'}</button></div>
      </div>
    </div>
    </ModalPortal>
  )
}
