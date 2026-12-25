import { useMemo, useState } from 'react'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { ModalPortal } from '../../../components/common/ModalPortal'
import { useAuthStore } from '../../../store/useAuthStore'
import { Chip, Section, faDigits } from '../../finance/components/fn'
import { ALL, useCorStore } from '../store/useCorStore'
import { DEFAULT_LAYOUT, STYLE_FA, sampleNo } from '../lib/model'
import type { CorPerson, CorTemplate } from '../types'
import { PeoplePick, useProjectPeople } from '../components/PeoplePick'
import { TemplateEditor } from '../components/TemplateEditor'
import { Slogans } from '../components/Slogans'
import { Terms } from '../components/Terms'
import { TransmittalIssuers } from '../components/TransmittalIssuers'

export function SettingsPage({ projectId }: { projectId: string }) {
  const cs = useCorStore(), admin = useAuthStore((s) => !!s.profile?.isAdmin)
  const [person, setPerson] = useState<CorPerson | 'new' | null>(null), [tpl, setTpl] = useState<CorTemplate | 'new' | null>(null)
  const people = cs.people.filter((p) => p.projectId === null || p.projectId === projectId)
  const locked = (p: CorPerson) => !admin && (p.projectId === null || p.canSign || p.canManage || p.seesSecret)
  return (
    <div style={{ display: 'grid', gap: 14 }}>
      {projectId === ALL && !admin ? <p className="cor-note">برای تعیین افراد مجاز، پروژه را از بالای صفحه انتخاب کنید.</p> :
      <Section title="افراد مجاز" hint={projectId === ALL ? 'این افراد به مکاتبات همهٔ پروژه‌ها دسترسی دارند. برای افراد یک پروژه، آن را از بالای صفحه انتخاب کنید.' : 'فقط این افراد نامه‌های پروژه را می‌بینند. دیگران تنها نامه‌ای را می‌بینند که به آن‌ها ارجاع شود.'} action={<button className="im-btn im-btn-primary im-btn-sm" onClick={() => setPerson('new')}><Plus size={13} /> افزودن شخص</button>}>
        {!people.length ? <p className="im-helper">هنوز کسی تعیین نشده است. دست‌کم یک امضاکننده لازم است.</p> : <ul className="cor-people">{people.map((p) => <li key={p.id}>
          <span><b>{cs.names.get(p.userId)?.name ?? '—'}</b><small>{p.signTitle || cs.names.get(p.userId)?.title}</small></span>
          <span className="cor-chips"><Chip>مشاهده</Chip>{(p.canWrite || p.canSign || p.canManage) && <Chip tone="good">نوشتن و ثبت</Chip>}{p.canSign && <Chip tone="good">امضا</Chip>}{p.canManage && <Chip tone="warn">مدیریت</Chip>}{p.seesSecret && <Chip tone="bad">محرمانه</Chip>}{p.needsAccord === true && <Chip>با امضای توافق‌نامه</Chip>}{p.needsAccord === false && <Chip>بدون توافق‌نامه</Chip>}{p.projectId === null && <Chip>همهٔ پروژه‌ها</Chip>}</span>
          {!locked(p) && <span className="cor-row"><button className="im-btn im-btn-ghost im-btn-sm" aria-label="ویرایش" onClick={() => setPerson(p)}><Pencil size={13} /></button><button className="im-btn im-btn-ghost im-btn-sm" aria-label="حذف" onClick={() => { if (window.confirm('دسترسی این شخص به مکاتبات برداشته شود؟')) void cs.removePerson(p.id) }}><Trash2 size={13} /></button></span>}
        </li>)}</ul>}
      </Section>}
      {projectId === ALL ? admin && <p className="cor-note">صادرکنندگان ترانسمیتال برای هر پروژه جداگانه تعیین می‌شوند؛ پروژه را از بالای صفحه انتخاب کنید.</p> : <TransmittalIssuers projectId={projectId} />}
      <Section title="الگوهای نامه" hint="سربرگ، رنگ، متن آغاز و پایان و رونوشت ثابت. نامه‌های صادرشده با تغییر الگو عوض نمی‌شوند." action={<button className="im-btn im-btn-primary im-btn-sm" onClick={() => setTpl('new')}><Plus size={13} /> الگوی جدید</button>}>
        {!cs.templates.length ? <p className="im-helper">الگویی ساخته نشده است؛ نامه‌ها با سربرگ پیش‌فرض شرکت صادر می‌شوند.</p> : <ul className="cor-people">{cs.templates.map((t) => <li key={t.id}>
          <span className="cor-row"><i className="cor-dot" style={{ background: t.layout.accent }} /><span><b>{t.name}</b><small>{STYLE_FA[t.layout.style]}</small></span></span>
          <span className="cor-chips">{t.isDefault && <Chip tone="good">پیش‌فرض</Chip>}</span>
          <span className="cor-row"><button className="im-btn im-btn-ghost im-btn-sm" aria-label="ویرایش" onClick={() => setTpl(t)}><Pencil size={13} /></button><button className="im-btn im-btn-ghost im-btn-sm" aria-label="حذف" onClick={() => { if (window.confirm(`الگوی «${t.name}» حذف شود؟`)) void cs.removeTemplate(t.id) }}><Trash2 size={13} /></button></span>
        </li>)}</ul>}
      </Section>
      {cs.slogans && <Slogans />}
      {cs.terms && <Terms />}
      {admin && <NumberSettings />}
      {person && <PersonForm projectId={projectId} person={person === 'new' ? null : person} admin={admin} onClose={() => setPerson(null)} />}
      {tpl && <TemplateEditor template={tpl === 'new' ? { id: '', name: '', isDefault: !cs.templates.length, layout: DEFAULT_LAYOUT, preset: { subject: '', body: '', cc: '' } } : tpl} onClose={() => setTpl(null)} />}
    </div>
  )
}

function NumberSettings() {
  const cs = useCorStore()
  const [x, setX] = useState(cs.settings), [busy, setBusy] = useState(false)
  const same = JSON.stringify(x) === JSON.stringify(cs.settings)
  return (
    <Section title="شمارهٔ نامه" hint="شماره برای همهٔ پروژه‌ها یکتا است و هر سال شمسی از ۱ شروع می‌شود. تغییر الگو فقط روی نامه‌های بعدی اثر دارد.">
      <div className="fn-form-grid">
        <div className="im-field"><label htmlFor="cn-p">الگو</label><input id="cn-p" dir="ltr" value={x.pattern} onChange={(e) => setX({ ...x, pattern: e.target.value })} /><span className="im-helper"><bdi dir="ltr">{'{year}'}</bdi> سال، <bdi dir="ltr">{'{dir}'}</bdi> نشان صادره یا وارده، <bdi dir="ltr">{'{seq}'}</bdi> شمارهٔ ردیف</span></div>
        <div className="im-field"><label htmlFor="cn-d">تعداد رقم ردیف</label><select id="cn-d" value={x.digits} onChange={(e) => setX({ ...x, digits: Number(e.target.value) })}>{[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n.toLocaleString('fa-IR')}</option>)}</select></div>
        <div className="im-field"><label htmlFor="cn-o">نشان صادره</label><input id="cn-o" value={x.outMark} onChange={(e) => setX({ ...x, outMark: e.target.value })} /></div>
        <div className="im-field"><label htmlFor="cn-i">نشان وارده</label><input id="cn-i" value={x.inMark} onChange={(e) => setX({ ...x, inMark: e.target.value })} /></div>
      </div>
      <div className="cor-row" style={{ marginTop: 10 }}><span className="im-helper" style={{ margin: 0 }}>نمونه: <b><bdi>{faDigits(sampleNo(x, 'out'))}</bdi></b> و <b><bdi>{faDigits(sampleNo(x, 'in'))}</bdi></b></span><button className="im-btn im-btn-primary im-btn-sm" disabled={same || busy} onClick={() => { setBusy(true); void cs.saveSettings(x).then(() => setBusy(false)) }}>ذخیره</button></div>
    </Section>
  )
}

function PersonForm({ projectId, person, admin, onClose }: { projectId: string; person: CorPerson | null; admin: boolean; onClose: () => void }) {
  const cs = useCorStore(), team = useProjectPeople(projectId)
  const every = useMemo(() => [...cs.names].map(([id, n]) => ({ id, ...n })).sort((a, b) => a.name.localeCompare(b.name, 'fa')), [cs.names])
  const [all, setAll] = useState(person ? person.projectId === null : projectId === ALL)
  const [who, setWho] = useState<string[]>(person ? [person.userId] : [])
  const [p, setP] = useState<Omit<CorPerson, 'id' | 'projectId' | 'userId'>>(person ?? { canWrite: false, canSign: false, canManage: false, seesSecret: false, signTitle: '', needsAccord: null }), [busy, setBusy] = useState(false)
  const save = async () => {
    setBusy(true)
    const ok = await cs.savePerson(all ? null : projectId, who[0], p)
    // moved between «this project» and «every project»: the old row goes
    if (ok && person && (person.projectId === null) !== all) await cs.removePerson(person.id)
    setBusy(false); if (ok) onClose()
  }
  const box = (k: 'canWrite' | 'canSign' | 'canManage' | 'seesSecret', label: string, hint: string, only = false) => <label className={only && !admin ? 'off' : ''}><input type="checkbox" checked={p[k]} disabled={only && !admin} onChange={(e) => setP({ ...p, [k]: e.target.checked })} /><span><b>{label}</b><small>{hint}</small></span></label>
  return (
    <ModalPortal className="cor-root"><div className="im-overlay"><div className="im-modal fn-form" style={{ maxWidth: 560 }} role="dialog" aria-modal="true" aria-label="دسترسی مکاتبات">
      <div className="im-modal-head"><div className="im-modal-title">{person ? cs.names.get(person.userId)?.name : 'افزودن شخص'}</div><button className="im-modal-close" onClick={onClose} aria-label="بستن">✕</button></div>
      {!person && <PeoplePick single list={projectId === ALL || (admin && all) ? every : team} value={who} onChange={setWho} />}
      <div className="cor-rights">
        <label className="off"><input type="checkbox" checked disabled /><span><b>مشاهده</b><small>همهٔ نامه‌های غیرمحرمانه</small></span></label>
        {box('canWrite', 'نوشتن و ثبت', 'نوشتن پیش‌نویس و ثبت نامهٔ وارده')}
        {box('canSign', 'امضای مجاز', 'امضا و صدور نامه با نام خودش', true)}
        {box('canManage', 'مدیریت', 'تعیین افراد، الگوها و ابطال', true)}
        {box('seesSecret', 'محرمانه', 'دیدن نامه‌های محرمانه', true)}
        {admin && projectId !== ALL && <label><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /><span><b>همهٔ پروژه‌ها</b><small>این دسترسی در همهٔ پروژه‌ها برقرار باشد</small></span></label>}
      </div>
      {p.canSign && <div className="im-field"><label htmlFor="cp-t">سمت زیر امضا</label><input id="cp-t" value={p.signTitle} placeholder={cs.names.get(who[0])?.title || 'مثلاً مجری طرح'} onChange={(e) => setP({ ...p, signTitle: e.target.value })} /></div>}
      {!all && projectId !== ALL && <div className="im-field"><label htmlFor="cp-a">امضای توافق‌نامه پیش از ورود</label><select id="cp-a" value={p.needsAccord === null ? '' : p.needsAccord ? 'yes' : 'no'} onChange={(e) => setP({ ...p, needsAccord: e.target.value === '' ? null : e.target.value === 'yes' })}><option value="">خودکار (مدیر پروژهٔ پیمانکار و مشاور)</option><option value="yes">لازم است</option>{admin && <option value="no">لازم نیست</option>}</select></div>}
      <div className="fn-form-foot"><button className="im-btn im-btn-ghost" onClick={onClose}>انصراف</button><button className="im-btn im-btn-primary" disabled={busy || !who.length} onClick={() => void save()}>ذخیره</button></div>
    </div></div></ModalPortal>
  )
}
