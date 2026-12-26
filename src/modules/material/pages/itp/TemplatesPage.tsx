import { useRef, useState } from 'react'
import { FileSpreadsheet, Loader2, Plus, Stamp } from 'lucide-react'
import { Chip, DataTable, Section, fmtD, type Col } from '../../../finance/components/fn'
import { JalaliDateInput } from '../../../../components/common/JalaliDateInput'
import { todayTehran } from '../../../../lib/today'
import { useAuthStore } from '../../../../store/useAuthStore'
import { useMaterialControlStore } from '../../store/useMaterialControlStore'
import { act, rpc, uploadFile, useTemplates } from '../../lib/itp/api'
import { readItpFile, type ItpPoint, type ParsedItp } from '../../lib/itp/parse'
import { askNewFile } from '../../lib/itp/place'
import type { MatTab } from '../../lib/control/nav'
import { planErrors, type Template } from '../../lib/itp/model'
import { emptyPoint, PlanEditor } from '../../components/itp/PlanEditor'
import { Area, Field, FileLinks, Sheet, fa } from '../../components/itp/bits'

const STATUS: Record<Template['status'], { label: string; tone: 'neutral' | 'good' | 'warn' }> = { draft: { label: 'پیش‌نویس', tone: 'warn' }, approved: { label: 'مصوب', tone: 'good' }, retired: { label: 'کنار گذاشته', tone: 'neutral' } }
type Draft = { id: string | null; title: string; maker: string; code: string; rev: string; standard: string; note: string; points: ItpPoint[]; notes: string[]; locked?: boolean; source?: { name: string; path: string } }
interface Incoming extends ParsedItp { file: File; on: boolean; twin: boolean }

/** The library: ITPs of the company by kind of goods, read from their Excel files, checked, approved, and used for the goods of every project. */
export function TemplatesPage({ projectId, onGo }: { projectId: string; onGo: (t: MatTab, s?: string) => void }) {
  const { data: rows, loading, error, reload } = useTemplates()
  const uid = useAuthStore((s) => s.profile?.id), admin = useAuthStore((s) => !!s.profile?.isAdmin)
  const roles = useMaterialControlStore((s) => s.myRoles(projectId).join(' ')).split(' ')
  const canApprove = admin || roles.includes('manager')
  const [q, setQ] = useState(''), [draft, setDraft] = useState<Draft | null>(null), [inbox, setInbox] = useState<Incoming[] | null>(null), [reading, setReading] = useState('')
  const [picked, setPicked] = useState<Set<string>>(new Set()), [approve, setApprove] = useState<Template[] | null>(null), [note, setNote] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const shown = rows.filter((t) => { const s = `${t.code} ${t.title} ${t.standard} ${t.maker}`.toLowerCase(); return words.every((w) => s.includes(w)) })
  const drafts = rows.filter((t) => t.status === 'draft')

  const read = async (list: FileList | null) => {
    const files = [...(list ?? [])]
    if (input.current) input.current.value = ''
    if (!files.length) return
    const out: Incoming[] = [], failed: string[] = []
    for (const [i, file] of files.entries()) {
      setReading(`${fa(i + 1)} از ${fa(files.length)}`)
      try { const got = await readItpFile(file); if (!got.length) failed.push(file.name); for (const p of got) { const twin = rows.some((t) => t.status !== 'retired' && t.code === p.docNo && t.title.toLowerCase() === p.title.toLowerCase() && t.maker.toLowerCase() === p.maker.toLowerCase()); out.push({ ...p, file, twin, on: !twin }) } } catch { failed.push(file.name) }
    }
    setReading('')
    setNote(failed.length ? `در این فایل‌ها جدول ITP پیدا نشد: ${failed.join('، ')}. جدول باید ستون شماره، فعالیت و ستون‌های M، C و T داشته باشد؛ برای فایل‌های PDF یا قالب دیگر، «ITP تازه» را بزنید و ایستگاه‌ها را وارد کنید.` : '')
    if (out.length) setInbox(out)
  }
  const openTemplate = async (t: Template) => {
    const r = await rpc<Template>('mtl_itp_template_get', { p_id: t.id }, 'خواندن الگو')
    if (r.ok) setDraft({ id: t.id, title: t.title, maker: t.maker, code: t.code, rev: t.rev, standard: t.standard, note: t.note, points: r.data.points ?? [], notes: [], locked: t.status !== 'draft' || (t.created_by !== uid && !canApprove), source: t.source_path ? { name: t.source_name, path: t.source_path } : undefined })
  }
  const cols: Col<Template>[] = [
    ...(canApprove && drafts.length ? [{ key: 'x', label: '', w: 34, render: (t: Template) => (t.status === 'draft' ? <input type="checkbox" aria-label={`انتخاب ${t.title}`} checked={picked.has(t.id)} onClick={(e) => e.stopPropagation()} onChange={(e) => setPicked((s) => { const n = new Set(s); if (e.target.checked) n.add(t.id); else n.delete(t.id); return n })} /> : null) }] : []),
    { key: 'c', label: 'کد', render: (t) => <b dir="ltr">{t.code || '—'}</b>, sort: (t) => t.code },
    { key: 't', label: 'کالا', render: (t) => <><span className="strong" dir="auto">{t.title}</span>{(t.maker || t.standard) && <span className="sub" dir="auto">{[t.maker, t.standard].filter(Boolean).join(' · ')}</span>}</>, sort: (t) => t.title },
    { key: 'r', label: 'ویرایش', render: (t) => <span dir="ltr">{t.rev}</span> },
    { key: 'n', label: 'ایستگاه', num: true, render: (t) => <>{fa(t.count)}<span className="sub">{fa(t.holds)} توقف</span></>, sort: (t) => t.count },
    { key: 's', label: 'وضعیت', render: (t) => <><Chip tone={STATUS[t.status].tone}>{STATUS[t.status].label}</Chip>{t.approval_ref && <span className="sub">{t.approval_ref} · {fmtD(t.approved_on)}</span>}</>, sort: (t) => t.status },
    { key: 'u', label: 'استفاده', render: (t) => (t.status === 'approved' ? <button className="im-btn im-btn-sm" onClick={(e) => { e.stopPropagation(); askNewFile({ tpl: t.id }); onGo('make', 'dossiers') }}>پروندهٔ کالا با این الگو</button> : t.status === 'draft' ? <span className="im-helper">پس از تصویب</span> : null) },
    { key: 'f', label: 'فایل اصلی', render: (t) => (t.source_path ? <FileLinks files={[{ path: t.source_path, name: t.source_name }]} /> : <span className="im-helper">{t.source_name || '—'}</span>) },
  ]
  return (
    <>
      <Section title="کتابخانهٔ ITP و QCP" hint="الگوی هر نوع کالا یک بار وارد و تصویب می‌شود و در همهٔ پروژه‌ها به کار می‌آید." flush
        action={<div className="qd-acts"><button className="im-btn im-btn-primary im-btn-sm" disabled={!!reading} onClick={() => input.current?.click()}>{reading ? <><Loader2 size={14} className="animate-spin" /> خواندن {reading}</> : <><FileSpreadsheet size={14} /> ورود از Excel</>}</button><button className="im-btn im-btn-sm" onClick={() => setDraft({ id: null, title: '', maker: '', code: '', rev: '0', standard: '', note: '', points: [emptyPoint('1', '', '1')], notes: [] })}><Plus size={14} /> ITP تازه</button></div>}>
        <input ref={input} type="file" hidden multiple accept=".xlsx,.xls,.xlsm" onChange={(e) => void read(e.target.files)} />
        <div className="mt-filters qd-pad"><input type="search" placeholder="جست‌وجو در کد، نام کالا، کارخانه یا استاندارد" aria-label="جست‌وجو" value={q} onChange={(e) => setQ(e.target.value)} />
          {canApprove && drafts.length > 0 && <><button className="im-btn im-btn-sm" onClick={() => setPicked(picked.size === drafts.length ? new Set() : new Set(drafts.map((t) => t.id)))}>{picked.size === drafts.length ? 'برداشتن انتخاب' : `انتخاب همهٔ پیش‌نویس‌ها (${fa(drafts.length)})`}</button>{picked.size > 0 && <button className="im-btn im-btn-primary im-btn-sm" onClick={() => setApprove(rows.filter((t) => picked.has(t.id)))}><Stamp size={14} /> تصویب {fa(picked.size)} الگو</button>}</>}
        </div>
        {(note || error) && <p className="mt-warn-line qd-pad" role="alert">{note || error}</p>}
        <DataTable cols={cols} rows={shown} rowKey={(t) => t.id} onRow={(t) => void openTemplate(t)} empty={loading ? 'در حال خواندن…' : rows.length ? 'با این جست‌وجو چیزی پیدا نشد.' : 'هنوز الگویی نیست. فایل‌های Excel ITP را یکجا انتخاب کنید؛ ایستگاه‌ها، مرحله‌ها و کدها خوانده و برای بازبینی نشان داده می‌شود.'} />
      </Section>
      {inbox && <ImportSheet projectId={projectId} items={inbox} onChange={setInbox} onClose={() => { setInbox(null); void reload() }} />}
      {draft && <TemplateSheet draft={draft} canApprove={canApprove} status={rows.find((t) => t.id === draft.id)?.status} onClose={() => { setDraft(null); void reload() }} onApprove={() => { const t = rows.find((x) => x.id === draft.id); setDraft(null); if (t) setApprove([t]) }} />}
      {approve && <ApproveSheet items={approve} onClose={() => { setApprove(null); setPicked(new Set()); void reload() }} />}
    </>
  )
}

/** What was read from the files, before anything is saved */
function ImportSheet({ projectId, items, onChange, onClose }: { projectId: string; items: Incoming[]; onChange: (x: Incoming[]) => void; onClose: () => void }) {
  const [edit, setEdit] = useState<number | null>(null), [done, setDone] = useState(0)
  const on = items.filter((x) => x.on)
  const set = (i: number, p: Partial<Incoming>) => onChange(items.map((x, k) => (k === i ? { ...x, ...p } : x)))
  const save = async () => {
    const paths = new Map<File, string>(), left: Incoming[] = []
    for (const x of on) {
      const path = paths.get(x.file) ?? (await uploadFile(projectId, x.file)) ?? ''
      paths.set(x.file, path)
      const ok = await act('mtl_itp_template_save', { p_id: null, p: { title: x.title, maker: x.maker, code: x.docNo, rev: x.rev, standard: x.standard, points: x.points, source_name: x.file.name, source_path: path } }, `ثبت «${x.title}»`)
      if (ok) setDone((n) => n + 1); else left.push(x)
    }
    // what was refused stays on the page with its reason above it
    if (left.length) { onChange(items.filter((x) => left.includes(x) || !x.on)); return false }
    return true
  }
  const cur = edit == null ? null : items[edit]
  return (
    <Sheet wide title={`${fa(items.length)} ITP خوانده شد`} subtitle="ایستگاه‌ها را بازبینی کنید؛ آنچه تیک دارد به‌صورت پیش‌نویس وارد کتابخانه می‌شود و پس از تصویب قابل استفاده است." submitLabel={done && done < on.length ? `ثبت ${fa(done)} از ${fa(on.length)}` : `ثبت ${fa(on.length)} پیش‌نویس`} disabled={!on.length || on.some((x) => !x.title.trim() || planErrors(x.points).length > 0)} onSubmit={save} onClose={onClose}>
      <div className="qd-import">
        {items.map((x, i) => (
          <article key={i} className={x.on ? 'on' : ''}>
            <label className="qd-check"><input type="checkbox" checked={x.on} onChange={(e) => set(i, { on: e.target.checked })} /><span><b dir="auto">{x.title}</b> {x.maker && <small dir="auto">{x.maker}</small>} <small dir="ltr">{x.docNo} · Rev {x.rev || '—'}</small></span></label>
            <span className="im-helper">{fa(x.points.length)} ایستگاه، {fa(new Set(x.points.map((p) => p.stage)).size)} مرحله · {x.file.name}</span>
            <button type="button" className="im-btn im-btn-sm" onClick={() => setEdit(edit === i ? null : i)}>{edit === i ? 'بستن جدول' : 'بازبینی جدول'}</button>
            {(x.twin || x.notes.length > 0) && <ul className="qd-notes">{x.twin && <li>همین کد و عنوان در کتابخانه هست؛ اگر ویرایش تازه است، شمارهٔ ویرایش را عوض کنید و تیک بزنید</li>}{x.notes.map((n) => <li key={n}>{n}</li>)}</ul>}
            {x.on && planErrors(x.points).length > 0 && <p className="im-err">پیش از ثبت اصلاح شود: {planErrors(x.points).slice(0, 4).map(([r, t]) => `ردیف ${fa(r + 1)} ${t}`).join('، ')}</p>}
            {edit === i && cur && <div className="qd-import-edit"><div className="fn-form-grid"><Field label="عنوان کالا" required><input dir="auto" value={cur.title} onChange={(e) => set(i, { title: e.target.value })} /></Field><Field label="کارخانه" hint="اگر QCP ویژهٔ یک سازنده است"><input dir="auto" value={cur.maker} onChange={(e) => set(i, { maker: e.target.value })} /></Field><Field label="کد مدرک"><input dir="ltr" value={cur.docNo} onChange={(e) => set(i, { docNo: e.target.value })} /></Field><Field label="ویرایش"><input dir="ltr" value={cur.rev} onChange={(e) => set(i, { rev: e.target.value })} /></Field><Field label="استاندارد مرجع"><input dir="auto" value={cur.standard} onChange={(e) => set(i, { standard: e.target.value })} /></Field></div><PlanEditor points={cur.points} onChange={(points) => set(i, { points })} /></div>}
          </article>
        ))}
      </div>
    </Sheet>
  )
}

function TemplateSheet({ draft, status, canApprove, onClose, onApprove }: { draft: Draft; status?: Template['status']; canApprove: boolean; onClose: () => void; onApprove: () => void }) {
  const [d, setD] = useState(draft)
  const set = (p: Partial<Draft>) => setD((x) => ({ ...x, ...p }))
  const save = (id: string | null) => act('mtl_itp_template_save', { p_id: id, p: { title: d.title, maker: d.maker, code: d.code, rev: d.rev, standard: d.standard, note: d.note, points: d.points, ...(id ? {} : { source_name: d.source?.name ?? '', source_path: d.source?.path ?? '' }) } }, 'ثبت الگو')
  const nextRev = () => { const n = Number(d.rev); setD({ ...d, id: null, locked: false, rev: Number.isFinite(n) ? String(n + 1) : `${d.rev}+` }) }
  return (
    <Sheet wide title={d.id ? d.title : d.title || 'ITP تازه'} subtitle={status ? `${STATUS[status].label}${d.locked ? ' · برای تغییر، ویرایش تازه بسازید' : ''}` : 'پیش‌نویس تازه'} submitLabel="ذخیرهٔ پیش‌نویس" onClose={onClose} disabled={!d.title.trim() || !d.points.length || planErrors(d.points).length > 0} onSubmit={d.locked ? undefined : () => save(d.id)}>
      <div className="qd-acts" style={{ marginBottom: 12 }}>
        {d.locked && <button className="im-btn im-btn-sm" onClick={nextRev}>ساخت ویرایش تازه از این</button>}
        {canApprove && status === 'draft' && <button className="im-btn im-btn-sm im-btn-primary" onClick={onApprove}><Stamp size={14} /> تصویب</button>}
        {canApprove && status === 'approved' && d.id && <button className="im-btn im-btn-sm" onClick={async () => { if (await act('mtl_itp_template_step', { p_id: d.id, p_step: 'retire', p: {} }, 'کنار گذاشتن الگو')) onClose() }}>کنار گذاشتن</button>}
        {status === 'draft' && d.id && <button className="im-btn im-btn-sm qd-danger-ghost" onClick={async () => { if (window.confirm(`پیش‌نویس «${d.title}» حذف شود؟`) && await act('mtl_itp_template_step', { p_id: d.id, p_step: 'delete', p: {} }, 'حذف پیش‌نویس')) onClose() }}>حذف پیش‌نویس</button>}
        {d.source?.path && <FileLinks files={[d.source]} />}
      </div>
      {!d.locked && <div className="fn-form-grid"><Field label="عنوان کالا" required><input dir="auto" value={d.title} onChange={(e) => set({ title: e.target.value })} /></Field><Field label="کارخانه" hint="اگر QCP ویژهٔ یک سازنده است"><input dir="auto" value={d.maker} onChange={(e) => set({ maker: e.target.value })} /></Field><Field label="کد مدرک"><input dir="ltr" value={d.code} onChange={(e) => set({ code: e.target.value })} /></Field><Field label="ویرایش"><input dir="ltr" value={d.rev} onChange={(e) => set({ rev: e.target.value })} /></Field><Field label="استاندارد مرجع"><input dir="auto" value={d.standard} onChange={(e) => set({ standard: e.target.value })} /></Field><Field label="توضیح" span><Area label="توضیح" rows={2} value={d.note} onChange={(note) => set({ note })} /></Field></div>}
      <PlanEditor points={d.points} onChange={d.locked ? undefined : (points) => set({ points })} />
    </Sheet>
  )
}

function ApproveSheet({ items, onClose }: { items: Template[]; onClose: () => void }) {
  const [ref, setRef] = useState(''), [on, setOn] = useState(todayTehran())
  return (
    <Sheet title={items.length === 1 ? `تصویب «${items[0].title}»` : `تصویب ${fa(items.length)} الگو`} subtitle="الگوی مصوب قفل می‌شود و در ساخت ITP کالاها به کار می‌رود. ویرایش قبلی همان کد کنار گذاشته می‌شود." submitLabel="تصویب" disabled={!ref.trim()} onClose={onClose}
      onSubmit={async () => { for (const t of items) if (!(await act('mtl_itp_template_step', { p_id: t.id, p_step: 'approve', p: { ref, on } }, `تصویب «${t.title}»`))) return false; return true }}>
      <Field label="مرجع تصویب" required hint="مرجع و شمارهٔ نامه یا صورت‌جلسهٔ تصویب"><input value={ref} onChange={(e) => setRef(e.target.value)} /></Field>
      <Field label="تاریخ تصویب"><JalaliDateInput value={on} onChange={(v) => setOn(v || todayTehran())} /></Field>
      {items.length > 1 && <p className="im-helper" dir="auto">{items.map((t) => t.title).join('، ')}</p>}
    </Sheet>
  )
}
