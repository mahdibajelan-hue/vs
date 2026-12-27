import { useEffect, useState } from 'react'
import { ExternalLink, UserPlus } from 'lucide-react'
import { Chip, DataTable, Section, fmtD, type Col } from '../../../finance/components/fn'
import { JalaliDateInput } from '../../../../components/common/JalaliDateInput'
import { todayTehran } from '../../../../lib/today'
import { useAuthStore } from '../../../../store/useAuthStore'
import { useMaterialControlStore } from '../../store/useMaterialControlStore'
import { act, rpc, useInspectors, useTpiRule } from '../../lib/itp/api'
import type { Inspector } from '../../lib/itp/model'
import { Field, Sheet, fa } from '../../components/itp/bits'

/** The third-party inspectors of the project: a person each, with an agency and an end date. Taking one off closes the door at once; the reports stay. */
export function InspectorsPage({ projectId }: { projectId: string }) {
  const { data: rows, loading, error, reload } = useInspectors(projectId)
  const admin = useAuthStore((s) => !!s.profile?.isAdmin), uid = useAuthStore((s) => s.profile?.id), roles = useMaterialControlStore((s) => s.myRoles(projectId).join(' ')).split(' ')
  const { data: rule } = useTpiRule(projectId), own = rule?.arranger === 'contractor'
  const can = admin || roles.includes('manager') || roles.includes('consultant') || (own && (roles.includes('contractor') || roles.includes('controller'))), today = todayTehran()
  const [edit, setEdit] = useState<Inspector | 'new' | null>(null)
  const state = (x: Inspector): ['good' | 'bad' | 'neutral', string] => (!x.active ? ['neutral', 'غیرفعال'] : x.valid_until && x.valid_until < today ? ['bad', 'اعتبار تمام شده'] : ['good', 'فعال'])
  const cols: Col<Inspector>[] = [
    { key: 'n', label: 'بازرس', render: (x) => <><span className="strong">{x.name}</span><span className="sub">{x.agency}</span></>, sort: (x) => x.name },
    { key: 's', label: 'وضعیت', render: (x) => { const [t, l] = state(x); return <Chip tone={t}>{l}</Chip> } },
    { key: 'u', label: 'اعتبار تا', render: (x) => (x.valid_until ? fmtD(x.valid_until) : 'بدون پایان'), sort: (x) => x.valid_until ?? '9' },
    { key: 'o', label: 'کار باز', num: true, render: (x) => fa(x.open), sort: (x) => x.open }, { key: 't', label: 'گزارش ثبت‌شده', num: true, render: (x) => fa(x.total), sort: (x) => x.total },
  ]
  return (
    <Section title="بازرسان شخص ثالث" hint={`بازرس با حساب شخصی خود وارد می‌شود و فقط کالاها و درخواست‌های تخصیص‌یافته به خودش را می‌بیند.${rule ? ` در این پروژه بازرس را ${own ? 'پیمانکار' : 'مشاور'} می‌گیرد؛ تغییر از تنظیمات ← بازرسی، آستانه‌ها و اولویت.` : ''}`} flush
      action={<div className="qd-acts">{rows.some((x) => x.user_id === uid && x.active) && <a className="im-btn im-btn-sm" href="?inspector=1"><ExternalLink size={14} /> صفحهٔ بازرسی من</a>}{can && <button className="im-btn im-btn-primary im-btn-sm" onClick={() => setEdit('new')}><UserPlus size={14} /> افزودن بازرس</button>}</div>}>
      {error && <p className="mt-warn-line qd-pad" role="alert">{error}</p>}
      <DataTable cols={cols} rows={rows} rowKey={(x) => x.id} onRow={can ? setEdit : undefined} empty={loading ? 'در حال خواندن…' : 'هنوز بازرسی تعریف نشده است. ابتدا مدیر سامانه برای بازرس حساب کاربری می‌سازد؛ به او هیچ نقش یا ماژولی ندهید. سپس همین‌جا او را اضافه کنید.'} />
      {edit && <InspectorSheet projectId={projectId} x={edit === 'new' ? null : edit} onClose={() => { setEdit(null); void reload() }} />}
    </Section>
  )
}
function InspectorSheet({ projectId, x, onClose }: { projectId: string; x: Inspector | null; onClose: () => void }) {
  const [who, setWho] = useState<{ id: string; name: string } | null>(x ? { id: x.user_id, name: x.name } : null), [q, setQ] = useState(''), [found, setFound] = useState<{ id: string; name: string }[]>([])
  const [agency, setAgency] = useState(x?.agency ?? ''), [until, setUntil] = useState(x?.valid_until ?? ''), [active, setActive] = useState(x?.active ?? true)
  useEffect(() => { if (q.trim().length < 3) { setFound([]); return } const t = setTimeout(async () => { const r = await rpc<{ id: string; name: string }[]>('mtl_inspector_people', { p_project: projectId, p_q: q }, 'جست‌وجوی شخص'); if (r.ok) setFound(r.data) }, 350); return () => clearTimeout(t) }, [q, projectId])
  return (
    <Sheet title={x ? x.name : 'افزودن بازرس'} submitLabel="ثبت" disabled={!who || !agency.trim()} onClose={onClose} onSubmit={() => act('mtl_inspector_save', { p_project: projectId, p: { user_id: who!.id, name: who!.name, agency, valid_until: until || null, active } }, 'ثبت بازرس')}>
      <Field label="شخص" required hint={who ? undefined : 'نام را بنویسید (دست‌کم سه حرف). اعضای تیم همین پروژه نشان داده نمی‌شوند، چون بازرس باید شخص ثالث باشد.'}>{who ? <span className="qd-file">{who.name}{!x && <button type="button" className="mt-linkbtn" onClick={() => setWho(null)}>تغییر</button>}</span> : <><input type="search" aria-label="نام بازرس" value={q} onChange={(e) => setQ(e.target.value)} /><ul className="qd-pick">{found.map((p) => <li key={p.id}><button type="button" onClick={() => setWho(p)}><b>{p.name}</b></button></li>)}</ul>{q.trim().length >= 3 && !found.length && <p className="im-helper">حسابی با این نام پیدا نشد؛ مدیر سامانه باید آن را بسازد.</p>}</>}</Field>
      <Field label="شرکت بازرسی" required><input value={agency} onChange={(e) => setAgency(e.target.value)} /></Field>
      <Field label="اعتبار تا" hint="پس از این تاریخ، دسترسی خودکار قطع می‌شود"><JalaliDateInput value={until} onChange={setUntil} /></Field>
      {x && <label className="qd-check"><input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} /> فعال است</label>}
      {x && !active && x.open > 0 && <p className="mt-warn-line">{fa(x.open)} بازرسی باز نزد این شخص است؛ مشاور باید آن‌ها را به بازرس دیگری تخصیص دهد.</p>}
    </Sheet>
  )
}
