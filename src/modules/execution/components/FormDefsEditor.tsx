import { useMemo, useState } from 'react'
import { Check, EyeOff, Plus, RotateCcw, Search, Trash2, X } from 'lucide-react'
import { fa } from './common'
import { BASE_FORMS, BASE_KEYS, FORM_GROUP_LABEL_FA, editedForm, type FieldDef, type FieldKind, type FormDef, type FormDefs, type FormEdit, type FormGroup, type Opt } from '../lib/formCatalog'

const KIND_FA: Record<FieldKind, string> = { text: 'متن', num: 'عدد', select: 'انتخابی', date: 'تاریخ', time: 'ساعت', km: 'کیلومتر' }
/** a field in the editor: the shipped one (maybe hidden) or one the project added */
interface Row extends FieldDef { hidden?: boolean; added?: boolean }
interface Work { title: string; en: string; hint: string; group: FormGroup; header: Row[]; columns: Row[] }
const newKey = () => `x${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`
const optText = (o?: Opt[]) => (o ?? []).map((x) => x.label).join('، ')
const parseOpts = (t: string, base?: Opt[]): Opt[] => t.split(/[،,]/).map((x) => x.trim()).filter(Boolean).map((label, i) => ({ value: base?.[i]?.value ?? label, label }))

/** the form as the editor holds it: the shipped fields with the project's edits, its added fields after them */
function toWork(key: string, defs: FormDefs): Work | null {
  const base = BASE_FORMS.find((f) => f.key === key)
  if (base) {
    const e = defs.edits?.[key], shown = editedForm(base, e)
    const rows = (part: 'header' | 'columns') => [
      ...base[part].map((b): Row => { const s = shown[part].find((x) => x.key === b.key); return s ? { ...s } : { ...b, hidden: true } }),
      ...(part === 'header' ? e?.addHeader ?? [] : e?.addColumns ?? []).map((x): Row => ({ ...x, added: true })),
    ]
    return { title: shown.title, en: shown.en, hint: shown.hint ?? '', group: base.group, header: rows('header'), columns: rows('columns') }
  }
  const c = defs.custom?.find((f) => f.key === key)
  return c ? { title: c.title, en: c.en, hint: c.hint ?? '', group: c.group, header: c.header.map((x) => ({ ...x, added: true })), columns: c.columns.map((x) => ({ ...x, added: true })) } : null
}
/** the editor's form back to what the settings keep: an edit of a shipped form, or the project's own form */
function fromWork(key: string, w: Work): { edit?: FormEdit; custom?: FormDef } {
  const base = BASE_FORMS.find((f) => f.key === key)
  const clean = (r: Row): FieldDef => { const { hidden: _h, added: _a, ...f } = r; return f }
  if (!base) return { custom: { key, title: w.title.trim() || key, en: w.en.trim(), hint: w.hint.trim() || undefined, group: w.group, kind: 'daily', sheet: '', signers: ['contractor', 'supervision'], header: w.header.map(clean), columns: w.columns.map(clean), metrics: [{ key: 'rows', label: 'ردیف ثبت‌شده', unit: 'ردیف', op: 'count' }] } }
  const diff = (part: 'header' | 'columns') => {
    const out: Record<string, NonNullable<FormEdit['header']>[string]> = {}
    for (const b of base[part]) {
      const r = w[part].find((x) => x.key === b.key && !x.added); if (!r) continue
      const e: NonNullable<FormEdit['header']>[string] = {}
      if (r.hidden) e.hidden = true
      if (r.label !== b.label) e.label = r.label
      if ((r.hint ?? '') !== (b.hint ?? '')) e.hint = r.hint ?? ''
      if ((r.unit ?? '') !== (b.unit ?? '')) e.unit = r.unit ?? ''
      if (!!r.req !== !!b.req) e.req = !!r.req
      if (b.options && optText(r.options) !== optText(b.options)) e.options = r.options
      if (Object.keys(e).length) out[b.key] = e
    }
    return out
  }
  const edit: FormEdit = {}
  if (w.title.trim() && w.title.trim() !== base.title) edit.title = w.title.trim()
  if (w.en.trim() && w.en.trim() !== base.en) edit.en = w.en.trim()
  if (w.hint.trim() !== (base.hint ?? '')) edit.hint = w.hint.trim()
  const h = diff('header'), c = diff('columns')
  if (Object.keys(h).length) edit.header = h
  if (Object.keys(c).length) edit.columns = c
  const ah = w.header.filter((x) => x.added).map(clean), ac = w.columns.filter((x) => x.added).map(clean)
  if (ah.length) edit.addHeader = ah
  if (ac.length) edit.addColumns = ac
  return { edit }
}

/**
 * «فرم‌های فنی — ساختار ثبت»: every technical form of the line workbench and the site minutes, as the project records
 * it. A shipped form can be renamed, its fields relabelled, helped, given other choices, made optional or hidden, and
 * fields added to its header or table; a project can add forms of its own. The fields the program itself needs (a
 * weld number, a result…) always stay. Changes are kept in the project's settings and apply at once everywhere.
 */
export function FormDefsEditor({ defs, canEdit, usedBy, onSave }: { defs: FormDefs; canEdit: boolean; usedBy: (formKey: string) => number; onSave: (next: (cur: FormDefs) => FormDefs) => Promise<boolean> }) {
  const all = useMemo(() => [...BASE_FORMS.map((f) => ({ key: f.key, title: defs.edits?.[f.key]?.title || f.title, en: f.en, group: f.group, mine: false, edited: !!defs.edits?.[f.key] })),
    ...(defs.custom ?? []).map((f) => ({ key: f.key, title: f.title, en: f.en, group: f.group, mine: true, edited: false }))], [defs])
  const [q, setQ] = useState(''), [g, setG] = useState<FormGroup | ''>('')
  const [sel, setSel] = useState<string>(''), [w, setW] = useState<Work | null>(null), [dirty, setDirty] = useState(false), [busy, setBusy] = useState(false)
  const [nf, setNf] = useState<{ title: string; key: string; group: FormGroup } | null>(null)
  const pick = (k: string) => { if (dirty && !window.confirm('تغییرات ذخیره‌نشدهٔ این فرم کنار گذاشته شود؟')) return; setSel(k); setW(toWork(k, defs)); setDirty(false) }
  const list = all.filter((f) => (!g || f.group === g) && (!q.trim() || `${f.title} ${f.en} ${f.key}`.toLowerCase().includes(q.trim().toLowerCase())))
  const put = (p: Partial<Work>) => { setW((x) => (x ? { ...x, ...p } : x)); setDirty(true) }
  const putRow = (part: 'header' | 'columns', i: number, p: Partial<Row>) => setW((x) => { if (!x) return x; const rows = [...x[part]]; rows[i] = { ...rows[i], ...p }; setDirty(true); return { ...x, [part]: rows } })
  const save = async () => {
    if (!w || !sel) return
    setBusy(true)
    const out = fromWork(sel, w)
    const ok = await onSave((cur) => {
      const edits = { ...(cur.edits ?? {}) }, custom = [...(cur.custom ?? [])]
      if (out.custom) { const i = custom.findIndex((f) => f.key === sel); if (i >= 0) custom[i] = out.custom; else custom.push(out.custom) }
      else if (out.edit && Object.keys(out.edit).length) edits[sel] = out.edit
      else delete edits[sel]
      return { edits, custom }
    })
    setBusy(false); if (ok) setDirty(false)
  }
  const reset = async () => { if (!sel || !window.confirm('همهٔ تغییرات این فرم برداشته شود و فرم به حالت اصلی برگردد؟')) return; setBusy(true); const ok = await onSave((cur) => { const edits = { ...(cur.edits ?? {}) }; delete edits[sel]; return { ...cur, edits } }); setBusy(false); if (ok) { setW(toWork(sel, { ...defs, edits: { ...defs.edits, [sel]: undefined as unknown as FormEdit } })); setDirty(false) } }
  const remove = async () => { if (!sel || usedBy(sel) > 0 || !window.confirm('این فرم پروژه حذف شود؟')) return; setBusy(true); const ok = await onSave((cur) => ({ ...cur, custom: (cur.custom ?? []).filter((f) => f.key !== sel) })); setBusy(false); if (ok) { setSel(''); setW(null); setDirty(false) } }
  const create = async () => {
    if (!nf || !nf.title.trim() || !nf.key || BASE_KEYS.has(nf.key) || all.some((f) => f.key === nf.key)) return
    const f: FormDef = { key: nf.key, title: nf.title.trim(), en: '', group: nf.group, kind: 'daily', sheet: '', signers: ['contractor', 'supervision'], header: [], columns: [{ key: 'sec', label: 'شماره سکشن', kind: 'text' }, { key: 'remark', label: 'ملاحظات', kind: 'text', wide: true }], metrics: [{ key: 'rows', label: 'ردیف ثبت‌شده', unit: 'ردیف', op: 'count' }] }
    setBusy(true); const ok = await onSave((cur) => ({ ...cur, custom: [...(cur.custom ?? []), f] })); setBusy(false)
    if (ok) { setNf(null); setSel(f.key); setW(toWork(f.key, { ...defs, custom: [...(defs.custom ?? []), f] })); setDirty(false) }
  }
  const Fields = ({ part, title }: { part: 'header' | 'columns'; title: string }) => {
    const rows = w![part]
    return (
      <fieldset className="fd-part"><legend>{title} <small>{fa(rows.filter((r) => !r.hidden).length)} فیلد</small></legend>
        <div className="fd-rows">
          <div className="fd-row fd-row-h" aria-hidden><span>کلید</span><span>عنوان فیلد</span><span>نوع</span><span>واحد</span><span>راهنما / گزینه‌ها</span><span>اجباری</span><span /></div>
          {rows.map((r, i) => { const locked = !r.added && !!BASE_FORMS.find((f) => f.key === sel)?.[part].find((x) => x.key === r.key)?.req; return (
            <div key={r.key} className={`fd-row${r.hidden ? ' off' : ''}${r.added ? ' add' : ''}`}>
              <code dir="ltr" title={r.key}>{r.key}</code>
              <input dir="auto" value={r.label} disabled={!canEdit || r.hidden} onChange={(e) => putRow(part, i, { label: e.target.value })} aria-label={`عنوان ${r.key}`} />
              {r.added ? <select value={r.kind} disabled={!canEdit} onChange={(e) => putRow(part, i, { kind: e.target.value as FieldKind, options: e.target.value === 'select' ? r.options ?? [] : undefined })} aria-label={`نوع ${r.key}`}>{(Object.keys(KIND_FA) as FieldKind[]).map((k) => <option key={k} value={k}>{KIND_FA[k]}</option>)}</select> : <span className="fd-kind">{KIND_FA[r.kind]}</span>}
              <input dir="ltr" value={r.unit ?? ''} disabled={!canEdit || r.hidden} onChange={(e) => putRow(part, i, { unit: e.target.value })} placeholder="—" aria-label={`واحد ${r.key}`} />
              {r.kind === 'select'
                ? <input value={optText(r.options)} disabled={!canEdit || r.hidden} onChange={(e) => putRow(part, i, { options: parseOpts(e.target.value, r.added ? undefined : r.options) })} placeholder="گزینه‌ها با ، جدا شوند" aria-label={`گزینه‌های ${r.key}`} />
                : <input value={r.hint ?? ''} disabled={!canEdit || r.hidden} onChange={(e) => putRow(part, i, { hint: e.target.value })} placeholder="راهنمای کوتاه (اختیاری)" aria-label={`راهنمای ${r.key}`} />}
              <input type="checkbox" checked={!!r.req} disabled={!canEdit || locked || r.hidden} onChange={(e) => putRow(part, i, { req: e.target.checked })} aria-label={`اجباری ${r.key}`} title={locked ? 'سامانه به این فیلد نیاز دارد' : undefined} />
              <span className="fd-act">{r.added
                ? canEdit && <button type="button" onClick={() => { setW((x) => x && { ...x, [part]: x[part].filter((_, j) => j !== i) }); setDirty(true) }} aria-label={`حذف ${r.label}`} title="حذف فیلد"><Trash2 size={14} /></button>
                : canEdit && !locked && <button type="button" className={r.hidden ? 'on' : ''} aria-pressed={!!r.hidden} onClick={() => putRow(part, i, { hidden: !r.hidden })} title={r.hidden ? 'نمایش دوباره' : 'پنهان در این پروژه'} aria-label={r.hidden ? `نمایش ${r.label}` : `پنهان‌کردن ${r.label}`}>{r.hidden ? <RotateCcw size={14} /> : <EyeOff size={14} />}</button>}</span>
            </div>
          ) })}
        </div>
        {canEdit && <button type="button" className="im-btn im-btn-sm fd-add" onClick={() => { setW((x) => x && { ...x, [part]: [...x[part], { key: newKey(), label: 'فیلد تازه', kind: 'text', added: true }] }); setDirty(true) }}><Plus size={13} /> افزودن فیلد به {part === 'header' ? 'سربرگ' : 'جدول'}</button>}
      </fieldset>
    )
  }
  const cur = all.find((f) => f.key === sel)
  return (
    <div className="fd">
      <aside className="fd-list" aria-label="فرم‌ها">
        <label className="fd-search"><Search size={14} aria-hidden /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="جست‌وجوی فرم…" aria-label="جست‌وجوی فرم" /></label>
        <div className="fd-groups" role="group" aria-label="دسته">{(['', ...Object.keys(FORM_GROUP_LABEL_FA)] as (FormGroup | '')[]).map((k) => <button key={k || 'all'} type="button" className={g === k ? 'on' : ''} onClick={() => setG(k)}>{k ? FORM_GROUP_LABEL_FA[k].replace(/\s*\(.*\)/, '') : 'همه'}</button>)}</div>
        <ul>{list.map((f) => (
          <li key={f.key}><button type="button" className={sel === f.key ? 'on' : ''} aria-current={sel === f.key} onClick={() => pick(f.key)}>
            <b>{f.title}</b><small dir="ltr">{f.en || f.key}</small>{(f.edited || f.mine) && <em>{f.mine ? 'فرم پروژه' : 'ویرایش‌شده'}</em>}</button></li>
        ))}{!list.length && <li className="fd-none">فرمی پیدا نشد.</li>}</ul>
        {canEdit && (nf
          ? <div className="fd-new">
              <input value={nf.title} onChange={(e) => setNf({ ...nf, title: e.target.value })} placeholder="عنوان فرم تازه" aria-label="عنوان فرم تازه" />
              <input dir="ltr" value={nf.key} onChange={(e) => setNf({ ...nf, key: e.target.value.replace(/[^a-z0-9_]/gi, '').toLowerCase() })} placeholder="کلید لاتین (مثلاً hydro_test)" aria-label="کلید فرم تازه" />
              <select value={nf.group} onChange={(e) => setNf({ ...nf, group: e.target.value as FormGroup })} aria-label="دستهٔ فرم">{(Object.keys(FORM_GROUP_LABEL_FA) as FormGroup[]).map((k) => <option key={k} value={k}>{FORM_GROUP_LABEL_FA[k]}</option>)}</select>
              {nf.key && (BASE_KEYS.has(nf.key) || all.some((f) => f.key === nf.key)) && <small className="fd-err">این کلید گرفته شده است.</small>}
              <span><button type="button" className="im-btn im-btn-sm" onClick={() => setNf(null)}><X size={13} /> انصراف</button>
                <button type="button" className="im-btn im-btn-primary im-btn-sm" disabled={busy || !nf.title.trim() || !nf.key || BASE_KEYS.has(nf.key) || all.some((f) => f.key === nf.key)} onClick={() => void create()}><Check size={13} /> ساخت فرم</button></span>
            </div>
          : <button type="button" className="im-btn im-btn-sm fd-newbtn" onClick={() => setNf({ title: '', key: '', group: 'pipeline' })}><Plus size={13} /> فرم تازهٔ پروژه</button>)}
      </aside>
      <section className="fd-edit" aria-label="ویرایش فرم">
        {!w || !cur ? <p className="fd-empty">یک فرم را از فهرست انتخاب کنید تا عنوان، فیلدهای سربرگ و ستون‌های جدولش را ببینید و تغییر دهید.</p> : <>
          <header className="fd-head">
            <div><b>{w.title || cur.title}</b><small dir="ltr">{cur.key}</small></div>
            {cur.mine ? <span className="fd-tag mine">فرم پروژه</span> : cur.edited ? <span className="fd-tag">ویرایش‌شده</span> : <span className="fd-tag base">فرم اصلی</span>}
          </header>
          <div className="fd-texts">
            <label><span>عنوان فارسی</span><input value={w.title} disabled={!canEdit} onChange={(e) => put({ title: e.target.value })} /></label>
            <label><span>نام انگلیسی برگه</span><input dir="ltr" value={w.en} disabled={!canEdit} onChange={(e) => put({ en: e.target.value })} /></label>
            <label className="wide"><span>راهنمای بالای جدول</span><input value={w.hint} disabled={!canEdit} onChange={(e) => put({ hint: e.target.value })} placeholder="اختیاری" /></label>
          </div>
          {Fields({ part: 'header', title: 'فیلدهای سربرگ' })}
          {Fields({ part: 'columns', title: 'ستون‌های جدول' })}
          <p className="lw-note">فیلدهای افزوده در جدول صورتجلسه ثبت می‌شوند و روی برگهٔ چاپی، زیر جدول اصلی فرم، در بخش «اطلاعات تکمیلی» می‌آیند. فیلدهایی که سامانه به آن‌ها نیاز دارد (مثل شمارهٔ سرجوش و نتیجه) پنهان یا اختیاری نمی‌شوند.</p>
          {canEdit && <footer className="fd-foot">
            {cur.mine ? <button type="button" className="im-btn im-btn-sm" disabled={busy || usedBy(cur.key) > 0} title={usedBy(cur.key) ? `${usedBy(cur.key)} صورتجلسه با این فرم ثبت شده` : undefined} onClick={() => void remove()}><Trash2 size={13} /> حذف فرم</button>
              : cur.edited && <button type="button" className="im-btn im-btn-sm" disabled={busy} onClick={() => void reset()}><RotateCcw size={13} /> بازگشت به فرم اصلی</button>}
            <span className="fd-state" role="status">{busy ? 'در حال ذخیره…' : dirty ? 'تغییرات ذخیره نشده' : 'ذخیره‌شده'}</span>
            <button type="button" className="im-btn im-btn-primary" disabled={busy || !dirty} onClick={() => void save()}><Check size={15} /> ذخیرهٔ فرم</button>
          </footer>}
        </>}
      </section>
    </div>
  )
}
