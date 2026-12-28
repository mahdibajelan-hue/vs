import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { Briefcase, ChevronDown, LayoutGrid, Loader2, Pencil, Plus, RotateCcw, Search, Trash2 } from 'lucide-react'
import type { UcUser } from '../types'
import { compareRoles, MODULE_FA, removePosition, roleFa, SIDE, usePersonOverview, type PersonPosition } from '../lib/people'
import { refreshPerson, removeOrgPosition, setModuleLevel, usePersonAccess, type AccessChange, type OrgPosition } from '../lib/personAccess'
import { usePersonTruth } from '../lib/truth'
import { gapText, REAL_FA, realText, type TruthModule } from '../lib/truthText'
import { choiceOf, explain, isException, type Choice, type ModuleAccess } from '../lib/explain'
import { innerRole, LEVEL, moduleLevels, type Level } from '../lib/levels'
import { faNum } from '../lib/format'
import { Badge, ConfirmDialog, EmptyState, useToast } from '../components/ui'
import { useModuleRules } from '../lib/rules'
import { ShamsiDate } from '../../../components/common/ShamsiField'
import { SideMark } from '../components/SideMark'
import { EffectView, PositionForm, useEffectOf } from '../components/PositionForm'
import { ProjectsTab } from './ProjectsTab'

const STATE_FA = { match: 'مطابق سمت', differs: 'دستی، متفاوت با سمت', missing: 'هنوز داده نشده', extra: 'نقش اضافه' } as const
const faDate = (iso: string) => new Date(iso).toLocaleDateString('fa-IR-u-ca-persian', { year: 'numeric', month: 'long', day: 'numeric' })

/**
 * «سمت و دسترسی»: the positions decide, the modules below say what the server really allows and why, and an exception is
 * made and taken back on the same row. Everything is read from um_person_access.
 */
export function AccessTab({ user, onOffice }: { user: UcUser; onOffice: () => void }) {
  return (
    <div className="flex flex-col gap-4">
      <Positions user={user} />
      <Modules user={user} onOffice={onOffice} />
      <details className="uc-card uc-advanced">
        <summary>پروژه‌ها: افزودن گروهی به پروژه‌ها، نقش در محصول‌ها و محدودهٔ دید</summary>
        <ProjectsTab user={user} />
      </details>
    </div>
  )
}

// ---------------------------------------------------------------- positions

type Removing = { title: string; place: string; change: AccessChange }

function Positions({ user }: { user: UcUser }) {
  const { data: ov, error: ovError, reload } = usePersonOverview(user.id)
  const { data: access, error } = usePersonAccess(user.id)
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState('')
  const [removing, setRemoving] = useState<Removing | null>(null)
  const orgs = access?.org_positions ?? []
  const own = useMemo(() => ov?.positions ?? [], [ov])
  const takenProjects = useMemo(() => new Set(own.map((p) => p.projectId)), [own])
  const takenPrograms = new Set(orgs.map((o) => o.program_id ?? ''))
  // a role in a module on a project where the person holds no position; one that comes from a program's position is no exception
  const extras = useMemo(() => (ov?.moduleRoles ?? []).filter((r) => (!r.projectId || !takenProjects.has(r.projectId)) && (r.source === 'manual' || !orgs.length)), [ov, takenProjects, orgs.length])
  const rule = !!access?.rule
  const form = { userId: user.id, rule, takenProjects, takenPrograms, hasAll: orgs.some((o) => o.scope === 'all') }
  const done = () => { setAdding(false); setEditing(''); reload() }
  const none = !!ov && !!access && !own.length && !orgs.length

  return (
    <section className="uc-card">
      <header className="uc-sec-head">
        <span className="uc-sec-ico"><Briefcase size={15} /></span>
        <div className="min-w-0 flex-1">
          <h2>سمت‌ها</h2>
          <p>سمت تعیین می‌کند این فرد کجا و چه کاری می‌تواند بکند.</p>
        </div>
        {!adding && <button className="uc-btn uc-btn-sm uc-btn-primary" onClick={() => { setEditing(''); setAdding(true) }} disabled={!ov || !access}><Plus size={13} /> افزودن سمت</button>}
      </header>
      {adding && <div className="px-4 pb-4"><PositionForm {...form} onDone={done} /></div>}
      {ovError || error ? <p className="uc-note is-bad" role="alert">{ovError || error}</p>
        : !ov || !access ? <div className="flex items-center gap-2 p-4 text-[12.5px]" style={{ color: 'var(--uc-muted)' }}><Loader2 size={14} className="animate-spin" /> بارگذاری سمت‌ها…</div>
        : none && !adding ? <EmptyState icon={<Briefcase size={20} />} title="هنوز سمتی ندارد" text={user.isAdmin ? 'مدیر سیستم به همه‌جا دسترسی دارد، ولی برای امضا و تأیید در یک پروژه باید سمت داشته باشد.' : 'با «افزودن سمت» بگویید در یک پروژه، یک طرح یا کل سازمان چه‌کاره است.'} />
        : (
          <ul className="uc-pos-list">
            {orgs.map((o) => editing === o.id ? <li key={o.id}><PositionForm {...form} org={o} onDone={done} /></li>
              : <OrgRow key={o.id} o={o} onEdit={() => { setAdding(false); setEditing(o.id) }} onRemove={() => setRemoving({ title: o.title, place: o.place, change: { kind: 'org_remove', id: o.id } })} />)}
            {own.map((p) => editing === p.projectId ? <li key={p.projectId}><PositionForm {...form} project={p} onDone={done} /></li>
              : <ProjectRow key={p.projectId} p={p} cmp={compareRoles(p, ov.moduleRoles)} onEdit={() => { setAdding(false); setEditing(p.projectId) }} onRemove={() => setRemoving({ title: p.title, place: p.project, change: { kind: 'project_remove', project: p.projectId } })} />)}
          </ul>
        )}
      {extras.length > 0 && (
        <div className="uc-extras">
          <p className="uc-eyebrow">نقش در ماژول بدون سمت در همان پروژه</p>
          <div className="flex flex-wrap gap-1.5">{extras.map((r, i) => <Badge key={i} tone="direct" title={r.source === 'team' ? 'از تیم' : 'دستی'}>{MODULE_FA[r.module]}: {roleFa(r.role)} · {r.project || 'پروژهٔ نامشخص'}</Badge>)}</div>
        </div>
      )}
      {removing && <RemoveDialog userId={user.id} rule={rule} r={removing} onClose={(ok) => { setRemoving(null); if (ok) reload() }} />}
    </section>
  )
}

function RemoveDialog({ userId, rule, r, onClose }: { userId: string; rule: boolean; r: Removing; onClose: (done: boolean) => void }) {
  const notify = useToast()
  const { effect, error, busy } = useEffectOf(userId, r.change)
  return (
    <ConfirmDialog tone="danger" title="حذف سمت" confirmLabel="حذف سمت"
      description={<><span className="mb-2 block">سمت «{r.title}» در «{r.place}» حذف می‌شود و نقش‌هایی که از آن آمده برداشته می‌شود. نقش‌های دستی دست نمی‌خورند.</span><EffectView effect={effect} error={error} busy={busy} rule={rule} /></>}
      onClose={() => onClose(false)}
      onConfirm={async () => {
        const err = r.change.kind === 'org_remove' ? await removeOrgPosition(r.change.id) : r.change.kind === 'project_remove' ? await removePosition(userId, r.change.project).then((x) => (x.ok ? '' : x.error)) : ''
        if (!err) await refreshPerson(userId)
        notify(err || 'سمت حذف شد', err ? 'bad' : 'ok')
        onClose(!err)
      }} />
  )
}

function RowButtons({ place, edit, onEdit, onRemove }: { place: string; edit: string; onEdit: () => void; onRemove: () => void }) {
  return (
    <div className="flex shrink-0 items-center gap-1.5">
      <button className="uc-btn uc-btn-sm" onClick={onEdit}><Pencil size={12} /> {edit}</button>
      <button className="uc-btn uc-btn-sm uc-btn-ghost" onClick={onRemove} aria-label={`حذف سمت در ${place}`}><Trash2 size={13} /></button>
    </div>
  )
}

function OrgRow({ o, onEdit, onRemove }: { o: OrgPosition; onEdit: () => void; onRemove: () => void }) {
  const over = !!o.end && o.end < new Date().toLocaleDateString('en-CA')
  return (
    <li className="uc-posrow" style={{ '--side': o.side ? SIDE[o.side].color : 'var(--uc-line-2)' } as CSSProperties}>
      <div className="min-w-0 flex-1">
        <p className="uc-pos-title">{o.title} <span className="uc-place">{o.scope === 'all' ? 'کل سازمان' : `کل ${o.place.startsWith('طرح') ? '' : 'طرح '}${o.place}`}</span></p>
        <p className="uc-eyebrow">{o.scope === 'all' ? 'همهٔ پروژه‌های سازمان' : `هر ${faNum(o.projects)} پروژهٔ این طرح`} را پوشش می‌دهد، پروژه‌های آینده را هم. از راه این سمت عضو تیم پروژه‌ای نیست.{o.end && (over ? ` در ${faDate(o.end)} پایان یافته و بی‌اثر است.` : ` تا ${faDate(o.end)}.`)}</p>
      </div>
      <SideMark side={o.side} compact />
      <RowButtons place={o.place} edit="تغییر" onEdit={onEdit} onRemove={onRemove} />
    </li>
  )
}

function ProjectRow({ p, cmp, onEdit, onRemove }: { p: PersonPosition; cmp: ReturnType<typeof compareRoles>; onEdit: () => void; onRemove: () => void }) {
  return (
    <li className="uc-posrow" style={{ '--side': p.side ? SIDE[p.side].color : 'var(--uc-line-2)' } as CSSProperties}>
      <div className="min-w-0 flex-1">
        <p className="uc-pos-title">{p.title} <span className="uc-place">پروژه: {p.project}</span>{p.key === 'other' && <> <Badge tone="warn">سمت تعیین نشده</Badge></>}</p>
        <p className="uc-posroles">{cmp.length === 0 ? 'این سمت در ماژول‌ها نقشی نمی‌دهد' : cmp.map((c, i) => (
          <span key={i} className={`is-${c.state}`} title={STATE_FA[c.state] + (c.state === 'differs' ? ` (سمت می‌دهد: ${roleFa(c.want)})` : '')}>{MODULE_FA[c.module]}: <b>{c.state === 'missing' ? roleFa(c.want) : roleFa(c.have)}</b>{c.state !== 'match' && ` (${STATE_FA[c.state]})`}</span>
        ))}</p>
      </div>
      <SideMark side={p.side} compact />
      <RowButtons place={p.project} edit={p.key === 'other' ? 'تعیین سمت' : 'تغییر'} onEdit={onEdit} onRemove={onRemove} />
    </li>
  )
}

// ---------------------------------------------------------------- modules

function Modules({ user, onOffice }: { user: UcUser; onOffice: () => void }) {
  const { data, error } = usePersonAccess(user.id)
  // read again whenever the access itself was read again (a change was saved)
  const truth = usePersonTruth(user.id, data)
  const real = (key: string) => truth?.modules.find((t) => t.key === key)
  const [q, setQ] = useState('')
  const [showShut, setShowShut] = useState(false)
  const [editing, setEditing] = useState<{ key: string; to: 'level' | 'closed' } | null>(null)
  if (error && !data) return null // said above, in «سمت‌ها»
  if (!data) return <section className="uc-card p-4"><div className="uc-skeleton h-40" /></section>

  const open = data.modules.filter((m) => m.open)
  const exceptions = data.modules.filter(isException)
  const text = q.trim()
  const gaps = truth?.modules.filter((t) => !t.ok).length ?? 0
  const match = (m: ModuleAccess) => !text || m.label.includes(text)
  // what departs from the position leads, then what is open; the rest is folded
  const top = data.modules.filter((m) => m.open || isException(m) || !!real(m.key)).sort((a, b) => Number(isException(b)) - Number(isException(a)) || Number(b.open) - Number(a.open) || a.label.localeCompare(b.label, 'fa'))
  const shut = data.modules.filter((m) => !m.open && !isException(m) && !real(m.key))
  const row = (m: ModuleAccess) => <ModuleRow key={m.key} m={m} real={truth && !truth.admin ? real(m.key) ?? null : undefined} userId={user.id} rule={data.rule} edit={editing?.key === m.key ? editing.to : null} onEdit={(to) => setEditing(to ? { key: m.key, to } : null)} onOffice={onOffice} />
  const shownShut = shut.filter(match)

  return (
    <section className="uc-card overflow-hidden">
      <header className="uc-sec-head flex-wrap">
        <span className="uc-sec-ico"><LayoutGrid size={15} /></span>
        <div className="min-w-0 flex-1" style={{ minWidth: 220 }}>
          <h2>{data.admin ? 'همهٔ ماژول‌ها برایش باز است' : open.length ? `${faNum(open.length)} ماژول برایش باز است` : 'هیچ ماژولی برایش باز نیست'}</h2>
          <p>{data.admin ? 'مدیر سیستم است. برای محدود کردنش، در «سوابق» دسترسی مدیر سیستم را بردارید.' : `سطح هر ماژول از قاعدهٔ خود آن ماژول پرسیده شده است. ${gaps ? `${faNum(gaps)} ماژول با جدول سمت‌ها فرق دارد. ` : ''}${exceptions.length ? `${faNum(exceptions.length)} مورد به‌دست مدیر از سمت جدا شده و مشخص است.` : 'هیچ استثنایی ندارد.'}`}</p>
        </div>
        <div className="relative">
          <Search size={14} className="pointer-events-none absolute top-1/2 -translate-y-1/2" style={{ insetInlineStart: 11, color: 'var(--uc-muted)' }} />
          <input className="uc-input" style={{ paddingInlineStart: 32, minHeight: 36, width: 200 }} placeholder="جستجوی ماژول…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="جستجوی ماژول" />
        </div>
      </header>
      {!data.rule && !data.admin && <p className="uc-rule-off">قاعدهٔ سمت خاموش است: سمت ماژولی را باز یا بسته نمی‌کند و هر ماژولی که بسته نشده باز است. از صفحهٔ «سمت‌ها و دسترسی‌ها» روشنش کنید.</p>}
      <ul className="uc-mods">
        {top.filter(match).map(row)}
        {(showShut || text) && shownShut.map(row)}
      </ul>
      {text && !top.some(match) && !shownShut.length && <p className="uc-note pt-3">ماژولی با این نام پیدا نشد.</p>}
      {!text && shut.length > 0 && (
        <button className="uc-fold" onClick={() => setShowShut(!showShut)} aria-expanded={showShut}>
          <span>{faNum(shut.length)} ماژول دیگر بسته است</span>
          <span className="uc-fold-act">{showShut ? 'پنهان کردن' : 'نمایش'} <ChevronDown size={14} aria-hidden style={{ transform: showShut ? 'rotate(180deg)' : undefined }} /></span>
        </button>
      )}
    </section>
  )
}

const CHOICE: Record<Choice, string> = { position: 'طبق سمت', level: 'سطح دیگر…', closed: 'بسته' }

function ModuleRow({ m, real, userId, rule, edit, onEdit, onOffice }: { m: ModuleAccess; /** what the module really allows; null = nothing, undefined = not read yet */ real?: TruthModule | null; userId: string; rule: boolean; edit: 'level' | 'closed' | null; onEdit: (to: 'level' | 'closed' | null) => void; onOffice: () => void }) {
  const notify = useToast()
  const [busy, setBusy] = useState(false)
  const choice = choiceOf(m)
  const { has, why } = explain(m, rule)
  const office = m.key === 'office'
  const back = async () => {
    setBusy(true)
    const err = await setModuleLevel(userId, m.key, 'position')
    if (!err) await refreshPerson(userId)
    setBusy(false)
    notify(err || `«${m.label}» به سمت برگشت`, err ? 'bad' : 'ok')
    if (!err) onEdit(null)
  }
  // the office has no level of the table: its role is given in «هویت و امضا»
  const choices: Choice[] = office ? ['position', 'closed'] : ['position', 'level', 'closed']
  return (
    <li className={`uc-mod${choice !== 'position' ? ' is-exception' : ''}${m.open ? '' : ' is-shut'}`} aria-busy={busy}>
      <div className="uc-mod-line">
        <div className="min-w-0 flex-1">
          <b className="uc-mod-name">{m.label}</b>{real !== undefined && <> <span className="uc-real" data-l={real?.real ?? 'none'}>{REAL_FA[real?.real ?? 'none']}</span></>}
          {real !== undefined && real && real.items.some((i) => i.project) && <p className="uc-mod-why">در عمل: <b>{realText(real)}</b></p>}
          <p className="uc-mod-why">{real === undefined ? <b>{has}</b> : <>جدول و سمت: <b>{has}</b></>}، {why}
            {choice !== 'position' && <button className="uc-link" disabled={busy} onClick={() => void back()}><RotateCcw size={12} aria-hidden /> برگشت به سمت</button>}
            {office && m.source !== 'admin' && <button className="uc-link" onClick={onOffice}>تعیین نقش در دفتر</button>}
          </p>
          {gapText(real ?? undefined).map((g) => <p key={g} className="uc-gap">{g}</p>)}
        </div>
        {m.source !== 'admin' && (
          <div className="uc-choice" role="group" aria-label={`دسترسی به ${m.label}`}>
            {choices.map((c) => {
              const on = edit ? edit === c : choice === c
              return <button key={c} type="button" data-c={c} aria-pressed={on} disabled={busy} onClick={() => { if (c !== 'position') onEdit(edit === c ? null : c); else if (choice === 'position') onEdit(null); else void back() }}>{office && c === 'position' ? 'برای همه باز' : CHOICE[c]}</button>
            })}
          </div>
        )}
      </div>
      {edit && <ExceptionForm key={edit} m={m} userId={userId} to={edit} onDone={() => onEdit(null)} />}
    </li>
  )
}

/** a level (or closing) by hand: which, why and until when */
function ExceptionForm({ m, userId, to, onDone }: { m: ModuleAccess; userId: string; to: 'level' | 'closed'; onDone: () => void }) {
  const notify = useToast()
  const same = m.hand && m.hand.has_access === (to === 'level')
  const [level, setLevel] = useState<Level | ''>(to === 'level' ? (m.open ? m.level ?? '' : '') : 'none')
  const [reason, setReason] = useState((same && m.hand?.reason) || '')
  const [date, setDate] = useState((same && m.hand?.expires_at?.slice(0, 10)) || '')
  const [busy, setBusy] = useState(false)
  const ruled = useModuleRules((s) => !!s.on[m.key])
  const loadRules = useModuleRules((s) => s.load)
  useEffect(() => { void loadRules() }, [loadRules])
  const set = moduleLevels(m.key, ruled, null)
  // the inner role of a person can come from several projects, so it is not named here
  const note = innerRole(m.key) && !ruled ? 'در این ماژول سطح فقط در را باز می‌کند؛ کار هر کس با نقش داخلی اوست که از سمتش می‌آید.' : set.note
  const save = async () => {
    if (!level) return
    setBusy(true)
    // to the end of the chosen day, Tehran time
    const err = await setModuleLevel(userId, m.key, level, reason.trim(), date ? new Date(`${date}T23:59:00+03:30`).toISOString() : null)
    if (!err) await refreshPerson(userId)
    setBusy(false)
    notify(err || (level === 'none' ? `«${m.label}» برای این فرد بسته شد` : `«${m.label}» با سطح «${LEVEL[level].label}» باز شد`), err ? 'bad' : 'ok')
    if (!err) onDone()
  }
  return (
    <form className="uc-exform" onSubmit={(e) => { e.preventDefault(); void save() }}>
      {to === 'level' && (
        <fieldset>
          <legend className="uc-label">چه سطحی؟ فقط همین سطح را خواهد داشت، هرچه سمتش بدهد.</legend>
          <div className="flex flex-wrap gap-1.5">
            {set.levels.filter((l) => l !== 'none').map((l) => <button key={l} type="button" className="uc-lvopt" aria-pressed={level === l} onClick={() => setLevel(l)}><b>{LEVEL[l].label}</b><small>{set.does(l).does}</small></button>)}
          </div>
          {note && <p className="uc-eyebrow mt-2">{note}</p>}
        </fieldset>
      )}
      <div className="flex flex-wrap items-end gap-3">
        <label className="min-w-0 flex-1" style={{ flexBasis: 240 }}><span className="uc-label">دلیل</span><input className="uc-input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="مثلاً: جانشین موقت مدیر پروژه" /></label>
        <label style={{ width: 200 }}><span className="uc-label">تا چه تاریخی؟ (خالی = بدون پایان)</span><ShamsiDate value={date} onChange={setDate} clearable label="تاریخ پایان" /></label>
        <button type="submit" className={`uc-btn ${to === 'closed' ? 'uc-btn-danger' : 'uc-btn-primary'}`} disabled={busy || !level || !reason.trim()}>{busy && <Loader2 size={14} className="animate-spin" />}{to === 'closed' ? 'بستن ماژول' : 'ثبت سطح'}</button>
        <button type="button" className="uc-btn" onClick={onDone} disabled={busy}>انصراف</button>
      </div>
      {!reason.trim() && <p className="uc-eyebrow">دلیل را بنویسید تا بعد معلوم باشد چرا از سمت جدا شده است.</p>}
    </form>
  )
}
