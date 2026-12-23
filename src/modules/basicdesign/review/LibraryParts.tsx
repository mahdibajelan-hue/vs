import { useEffect, useMemo, useState } from 'react'
import { BookOpen, Check, ClipboardCheck, Minus, Pencil, Plus, Search, X } from 'lucide-react'
import { DISC_NAMES } from '../../engineering/lib/disciplines'
import { fa } from '../../execution/components/common'
import type { EngCycleRow, EngDocRow } from '../../execution/epcTypes'
import { useAuthStore } from '../../../store/useAuthStore'
import { useBdStore } from '../useBdStore'
import { cleanFa, dirOf, keepTags } from './faText'
import { listOfType, rankBank, TYPES, typeFa, typeOf, type BankItem, type CheckItem } from './library'
import { KIND, type Kind } from './reviewCore'
import { useLibrary } from './useLibrary'
import '../basicdesign.css'
import './review.css'

const norm = (t: string) => cleanFa(t).toLowerCase().replace(/\u200c/g, ' ')
/** choosing a standard comment while writing; the text comes into the form and stays editable */
export function BankPicker({ projectId, discipline, docType, onPick, onClose }: { projectId: string; discipline: string; docType: string; onPick: (b: BankItem, lang: 'fa' | 'en') => void; onClose: () => void }) {
  const { bank, loaded, load, call } = useLibrary()
  const [q, setQ] = useState('')
  useEffect(() => { void load(projectId) }, [load, projectId])
  const list = useMemo(() => rankBank(bank, q, { discipline, docType }, norm).slice(0, 40), [bank, q, discipline, docType])
  const pick = (b: BankItem, l: 'fa' | 'en') => { void call('ex_bd_bank_used', { p_id: b.id }); onPick(b, l) }
  return (
    <div className="rv-bank"><div className="rv-search"><Search size={14} aria-hidden /><input autoFocus dir="auto" value={q} placeholder="موضوع، استاندارد، تخصص یا نوع مدرک…" aria-label="جست‌وجو در بانک کامنت" onChange={(e) => setQ(e.target.value)} /><button type="button" aria-label="بستن بانک کامنت" onClick={onClose}><X size={14} /></button></div>
      <ul>{list.map((b) => <li key={b.id}><b>{b.topic || KIND[b.kind].fa}</b><small>{[b.discipline, b.docType && typeFa(b.docType), b.stdRef].filter(Boolean).map((x) => <bdi key={x}>{x}</bdi>)}</small><p dir={dirOf(b.bodyFa || b.bodyEn)}>{keepTags(b.bodyFa || b.bodyEn)}</p><div className="rv-line">{b.bodyFa && <button type="button" className="im-btn im-btn-sm im-btn-ghost" onClick={() => pick(b, 'fa')}>متن فارسی</button>}{b.bodyEn && <button type="button" className="im-btn im-btn-sm im-btn-ghost" onClick={() => pick(b, 'en')}>English</button>}</div></li>)}
        {!list.length && <li className="rv-mute">{loaded ? 'کامنتی با این جست‌وجو نیست.' : 'در حال خواندن…'}</li>}</ul></div>)
}

/** the checklist of the document's type on one submission; a finding opens a comment with its text */
export function ChecklistPanel({ projectId, doc, cycle, can, onIssue }: { projectId: string; doc: EngDocRow; cycle: EngCycleRow; can: boolean; onIssue: (text: string) => void }) {
  const { lists, marks, loaded, load, call } = useLibrary()
  const [chosen, setChosen] = useState(''), [open, setOpen] = useState(false), [err, setErr] = useState('')
  useEffect(() => { void load(projectId) }, [load, projectId])
  const mine = marks.filter((m) => m.cycleId === cycle.id), type = chosen || mine[0]?.docType || typeOf(doc.docNo, doc.title), list = listOfType(lists, type)
  const by = new Map(mine.filter((m) => m.docType === type).map((m) => [m.item, m])), done = list?.items.filter((i) => by.has(i.id)).length ?? 0, bad = [...by.values()].filter((m) => m.state === 'issue').length
  const set = async (i: CheckItem, s: 'ok' | 'issue' | 'na') => { const same = by.get(i.id)?.state === s; setErr(await call('ex_bd_check_set', { p_cycle: cycle.id, p_type: type, p_item: i.id, p_text: i.fa, p_state: same ? null : s, p_note: '' }) ?? ''); if (s === 'issue' && !same) onIssue(i.fa) }
  if (!loaded || (!can && !mine.length)) return null
  return (
    <section>
      <button type="button" className="rv-fold" aria-expanded={open} onClick={() => setOpen(!open)}><ClipboardCheck size={15} aria-hidden /><b>چک‌لیست بررسی</b><span>{fa(done)} از {fa(list?.items.length ?? 0)}{bad > 0 && ` · ${fa(bad)} ایراد`}</span></button>
      {open && <>
        <label>نوع مدرک<select value={type} disabled={!can} onChange={(e) => setChosen(e.target.value)}>{[...new Set([...TYPES.map((t) => t.k), ...lists.map((l) => l.docType)])].map((k) => <option key={k} value={k}>{listOfType(lists, k)?.titleFa ?? typeFa(k)}</option>)}</select></label>
        <ul className="rv-checks">{list?.items.map((i) => { const m = by.get(i.id); return <li key={i.id}><span title={m ? m.byName : undefined}>{i.fa}</span><div role="group" aria-label={i.fa}>{([['ok', 'درست', Check], ['issue', 'ایراد', X], ['na', 'موضوعیت ندارد', Minus]] as const).map(([k, l, I]) => <button key={k} type="button" className={`is-${k}`} disabled={!can} aria-pressed={m?.state === k} aria-label={l} title={l} onClick={() => void set(i, k)}><I size={14} /></button>)}</div></li> })}</ul>
        {can && <p className="rv-mute">با زدن «ایراد»، فرم کامنت با متن همان مورد باز می‌شود.</p>}{err && <p className="rv-err" role="alert">{err}</p>}</>}
    </section>)
}

/** settings: the bank and the checklists of this project */
export function LibraryCard({ projectId }: { projectId: string }) {
  const { bank, lists, loaded, load, call } = useLibrary(), canApprove = useBdStore((s) => s.canApprove), admin = useAuthStore((s) => !!s.profile?.isAdmin)
  const [tab, setTab] = useState<'bank' | 'lists'>('bank'), [q, setQ] = useState(''), [edit, setEdit] = useState<BankItem | null>(null), [type, setType] = useState('PID'), [err, setErr] = useState('')
  useEffect(() => { void load(projectId) }, [load, projectId])
  const words = norm(q).split(/\s+/).filter(Boolean), rows = bank.filter((b) => words.every((w) => norm([b.topic, b.bodyFa, b.bodyEn, b.stdRef, b.discipline, typeFa(b.docType)].join(' ')).includes(w))).sort((a, b) => Number(b.active) - Number(a.active) || a.discipline.localeCompare(b.discipline))
  const may = (b: BankItem) => (b.projectId ? canApprove : admin), blank: BankItem = { id: '', projectId, discipline: '', docType: '', kind: 'error', topic: '', bodyFa: '', bodyEn: '', stdRef: '', mandatory: true, active: true, uses: 0 }
  const save = async () => { if (!edit) return; const e = await call('ex_bd_bank_save', { p_project: edit.projectId, p_id: edit.id || null, p: { discipline: edit.discipline, doc_type: edit.docType, kind: edit.kind, topic: edit.topic, body_fa: edit.bodyFa, body_en: edit.bodyEn, std_ref: edit.stdRef, mandatory: edit.mandatory, active: edit.active } }); setErr(e ?? ''); if (!e) setEdit(null) }
  return (
    <div className="im-card rv-lib">
      <header><BookOpen size={17} aria-hidden /><h2>بانک کامنت و چک‌لیست‌ها</h2><div className="rv-seg" role="tablist"><button type="button" role="tab" aria-selected={tab === 'bank'} aria-checked={tab === 'bank'} onClick={() => setTab('bank')}>بانک کامنت</button><button type="button" role="tab" aria-selected={tab === 'lists'} aria-checked={tab === 'lists'} onClick={() => setTab('lists')}>چک‌لیست‌ها</button></div></header>
      {!loaded ? <div className="im-skeleton" style={{ height: 120 }} /> : tab === 'bank' ? <>
        <div className="rv-line"><input dir="auto" value={q} placeholder="جست‌وجو در بانک…" aria-label="جست‌وجو در بانک کامنت" style={{ flex: '1 1 220px', width: 'auto' }} onChange={(e) => setQ(e.target.value)} />{canApprove && <button type="button" className="im-btn im-btn-sm rv-main" onClick={() => setEdit(blank)}><Plus size={13} aria-hidden /> کامنت تازه</button>}</div>
        {edit && <div className="rv-form"><b>{edit.id ? 'ویرایش' : 'کامنت تازهٔ این پروژه'}</b><div className="rv-grid"><label>موضوع<input dir="auto" value={edit.topic} onChange={(e) => setEdit({ ...edit, topic: e.target.value })} /></label><label>استاندارد<input dir="auto" value={edit.stdRef} onChange={(e) => setEdit({ ...edit, stdRef: e.target.value })} /></label>
          <label>تخصص<select value={edit.discipline} onChange={(e) => setEdit({ ...edit, discipline: e.target.value })}><option value="">همه</option>{DISC_NAMES.map((d) => <option key={d}>{d}</option>)}</select></label><label>نوع مدرک<select value={edit.docType} onChange={(e) => setEdit({ ...edit, docType: e.target.value })}><option value="">همه</option>{TYPES.map((t) => <option key={t.k} value={t.k}>{t.fa}</option>)}</select></label>
          <label>نوع نظر<select value={edit.kind} onChange={(e) => setEdit({ ...edit, kind: e.target.value as Kind })}>{(Object.keys(KIND) as Kind[]).map((k) => <option key={k} value={k}>{KIND[k].fa}</option>)}</select></label><label>درجه<select value={edit.mandatory ? '1' : ''} onChange={(e) => setEdit({ ...edit, mandatory: !!e.target.value })}><option value="1">الزامی</option><option value="">توصیه‌ای</option></select></label></div>
          <textarea rows={2} dir="rtl" value={edit.bodyFa} placeholder="متن فارسی" aria-label="متن فارسی" onChange={(e) => setEdit({ ...edit, bodyFa: e.target.value })} /><textarea rows={2} dir="ltr" value={edit.bodyEn} placeholder="English text" aria-label="متن انگلیسی" onChange={(e) => setEdit({ ...edit, bodyEn: e.target.value })} />
          <div className="rv-line">{edit.id && <label className="rv-check"><input type="checkbox" checked={edit.active} onChange={(e) => setEdit({ ...edit, active: e.target.checked })} /> فعال</label>}<span style={{ flex: 1 }} /><button type="button" className="im-btn im-btn-sm im-btn-ghost" onClick={() => setEdit(null)}>انصراف</button><button type="button" className="im-btn im-btn-sm rv-main" disabled={!edit.bodyFa.trim() && !edit.bodyEn.trim()} onClick={() => void save()}>ذخیره</button></div></div>}
        <div className="fn-tbl-wrap" style={{ maxHeight: 420 }}><table className="ex-lines bd-table"><thead><tr><th>موضوع و متن</th><th>تخصص</th><th>نوع مدرک</th><th>استاندارد</th><th>دامنه</th><th /></tr></thead><tbody>{rows.map((b) => <tr key={b.id} style={b.active ? undefined : { opacity: 0.5 }}><td className="t"><b>{b.topic}</b><div dir={dirOf(b.bodyFa || b.bodyEn)}>{keepTags(b.bodyFa || b.bodyEn)}</div></td><td>{b.discipline || 'همه'}</td><td>{b.docType ? typeFa(b.docType) : 'همه'}</td><td dir="ltr">{b.stdRef}</td><td>{b.projectId ? 'این پروژه' : 'همهٔ پروژه‌ها'}</td><td>{may(b) && <button type="button" className="rv-x" aria-label={`ویرایش ${b.topic}`} onClick={() => setEdit(b)}><Pencil size={14} /></button>}</td></tr>)}{!rows.length && <tr><td colSpan={6} style={{ textAlign: 'center', padding: 16 }}>کامنتی با این جست‌وجو نیست.</td></tr>}</tbody></table></div>
      </> : <ListEditor key={`${type}:${listOfType(lists, type)?.projectId ?? ''}`} type={type} onType={setType} projectId={projectId} can={canApprove} onErr={setErr} />}
      {err && <p className="rv-err" role="alert">{err}</p>}
    </div>)
}
function ListEditor({ type, onType, projectId, can, onErr }: { type: string; onType: (t: string) => void; projectId: string; can: boolean; onErr: (e: string) => void }) {
  const { lists, call } = useLibrary(), l = listOfType(lists, type), text = (l?.items ?? []).map((i) => i.fa).join('\n')
  const [v, setV] = useState(text), [msg, setMsg] = useState('')
  const save = async (back?: boolean) => {
    // an item whose words stay the same keeps its id, so earlier findings still point to it
    const ids = new Map((l?.items ?? []).map((i) => [i.fa, i.id])), rows = [...new Set(v.split('\n').map((x) => x.trim()).filter(Boolean))].map((x) => ({ id: ids.get(x) ?? `u${Math.random().toString(36).slice(2, 9)}`, fa: x }))
    const e = await call('ex_bd_checklist_save', { p_project: projectId, p_type: type, p_title_fa: l?.titleFa ?? typeFa(type), p_title_en: l?.titleEn ?? '', p_items: back ? null : rows }); onErr(e ?? ''); setMsg(e ? '' : 'ذخیره شد.')
  }
  return <div style={{ display: 'grid', gap: 10 }}><label className="ex-lab">نوع مدرک<select value={type} onChange={(e) => onType(e.target.value)}>{TYPES.map((t) => <option key={t.k} value={t.k}>{listOfType(lists, t.k)?.titleFa ?? t.fa}</option>)}</select></label>
    <p className="im-helper" style={{ margin: 0 }}>{l?.projectId ? 'این پروژه فهرست ویژهٔ خود را دارد.' : 'فهرست عمومی همهٔ پروژه‌ها؛ با ذخیرهٔ تغییر، فهرست ویژهٔ این پروژه ساخته می‌شود.'} هر سطر یک مورد است.</p>
    <textarea rows={11} dir="rtl" value={v} disabled={!can} aria-label="موارد چک‌لیست" onChange={(e) => setV(e.target.value)} />
    {can && <div className="rv-line"><button type="button" className="im-btn im-btn-sm rv-main" disabled={v.trim() === text.trim() || !v.trim()} onClick={() => void save()}>ذخیره برای این پروژه</button>{l?.projectId && <button type="button" className="im-btn im-btn-sm im-btn-ghost" onClick={() => void save(true)}>بازگشت به فهرست عمومی</button>}<span role="status" className="rv-mute">{msg}</span></div>}</div>
}
