import { useEffect, useMemo, useState } from 'react'
import { ArrowDownLeft, ArrowUpRight, Check, Loader2, RefreshCcw } from 'lucide-react'
import { ShamsiDate } from '../../../components/common/ShamsiField'
import { useMasterDataStore } from '../../masterdata/store/useMasterDataStore'
import { MODULE_FA, setPosition, SIDE, useCatalog, type PersonPosition, type Side } from '../lib/people'
import { previewAccess, refreshPerson, setOrgPosition, type AccessChange, type AccessEffect, type OrgPosition } from '../lib/personAccess'
import { levelFa } from '../lib/explain'
import { faNum } from '../lib/format'
import { Segmented, useToast } from './ui'
import { SideMark } from './SideMark'

type Where = 'project' | 'program' | 'all'
const SIDES: (Side | 'none')[] = ['employer', 'consultant', 'contractor', 'none']

/** what a change opens and closes, computed by the server with the change made and taken back */
export function useEffectOf(userId: string, change: AccessChange | null) {
  const [state, setState] = useState<{ key: string; effect: AccessEffect | null; error: string }>({ key: '', effect: null, error: '' })
  const key = change ? JSON.stringify(change) : ''
  useEffect(() => {
    if (!key) return
    let live = true
    const t = setTimeout(() => void previewAccess(userId, JSON.parse(key) as AccessChange).then((r) => { if (live) setState({ key, ...r }) }), 200)
    return () => { live = false; clearTimeout(t) }
  }, [userId, key])
  const ready = !!key && state.key === key
  return { effect: ready ? state.effect : null, error: ready ? state.error : '', busy: !!key && !ready }
}

export function EffectView({ effect, error, busy, rule }: { effect: AccessEffect | null; error: string; busy: boolean; rule: boolean }) {
  if (error) return <p className="text-[12.5px]" style={{ color: 'var(--uc-bad)' }} role="alert">{error}</p>
  if (busy || !effect) return <p className="uc-eyebrow flex items-center gap-2" role="status"><Loader2 size={13} className="animate-spin" /> بررسی اثر این تغییر…</p>
  const named = (label: string, level: AccessEffect['opens'][number]['level'], inner: string[]) => `${label} (${[levelFa(level), ...inner].join('، ')})`
  const projects = effect.projects_after - effect.projects_before
  // the level may stay and only a role inside the module come or go (مسئول دفتر، …)
  const changed = (c: AccessEffect['changes'][number]) => {
    const gets = c.inner_to.filter((x) => !c.inner_from.includes(x)), loses = c.inner_from.filter((x) => !c.inner_to.includes(x))
    return `${c.label}: ${[c.from !== c.to && `از «${levelFa(c.from)}» به «${levelFa(c.to)}»`, gets.length && `نقش «${gets.join('، ')}» می‌گیرد`, loses.length && `نقش «${loses.join('، ')}» را از دست می‌دهد`].filter(Boolean).join('، ')}`
  }
  return (
    <div className="uc-effect" role="status">
      <div><b className="is-ok"><ArrowUpRight size={14} aria-hidden /> باز می‌شود</b>{effect.opens.length ? effect.opens.map((o) => named(o.label, o.level, o.inner)).join('، ') : 'هیچ ماژولی'}</div>
      <div><b className="is-bad"><ArrowDownLeft size={14} aria-hidden /> بسته می‌شود</b>{effect.closes.length ? effect.closes.map((o) => o.label).join('، ') : 'هیچ ماژولی'}</div>
      {effect.changes.length > 0 && <div className="is-wide"><b><RefreshCcw size={13} aria-hidden /> عوض می‌شود</b>{effect.changes.map(changed).join('؛ ')}</div>}
      <p className="is-wide uc-eyebrow">{projects ? `${faNum(Math.abs(projects))} پروژه ${projects > 0 ? 'بیشتر' : 'کمتر'} از اکنون می‌بیند` : 'پروژه‌هایی که می‌بیند تغییر نمی‌کند'}{!rule && '. قاعدهٔ سمت خاموش است؛ تا روشن نشود، سمت ماژولی را باز یا بسته نمی‌کند.'}</p>
    </div>
  )
}

/** «چه سمتی؟ کجا؟ تا چه تاریخی؟», with what it opens and closes before it is saved */
export function PositionForm({ userId, rule, project, org, takenProjects, takenPrograms, hasAll, onDone }: {
  userId: string
  rule: boolean
  /** the position being changed (its place stays; to move it, remove it and add another) */
  project?: PersonPosition
  org?: OrgPosition
  takenProjects: Set<string>
  takenPrograms: Set<string>
  hasAll: boolean
  onDone: () => void
}) {
  const notify = useToast()
  const projects = useMasterDataStore((s) => s.projects)
  const programs = useMasterDataStore((s) => s.programs)
  const { positions, loaded } = useCatalog()
  const editing = !!project || !!org
  const [key, setKey] = useState(org?.key ?? (project && project.key !== 'other' ? project.key : ''))
  const [where, setWhere] = useState<Where>(org?.scope ?? 'project')
  const [projectId, setProjectId] = useState(project?.projectId ?? '')
  const [programId, setProgramId] = useState(org?.program_id ?? '')
  const [end, setEnd] = useState(org?.end ?? '')
  const [saving, setSaving] = useState(false)

  const projectOptions = useMemo(() => projects.filter((p) => (project ? p.id === project.projectId : !takenProjects.has(p.id)))
    .map((p) => ({ id: p.id, label: p.shortName || p.officialName || p.projectCode || 'پروژهٔ بی‌نام', code: p.projectCode })).sort((a, b) => a.label.localeCompare(b.label, 'fa')), [projects, takenProjects, project])
  const programOptions = programs.filter((p) => (org ? p.id === org.program_id : !takenPrograms.has(p.id)))
  const inProgram = projects.filter((p) => p.programId === programId).length
  const chosen = positions.find((p) => p.key === key)
  const change: AccessChange | null = !key ? null
    : where === 'project' ? (projectId ? { kind: 'project', project: projectId, position: key } : null)
    : where === 'program' ? (programId ? { kind: 'org', position: key, scope: 'program', program: programId, end: end || null } : null)
    : { kind: 'org', position: key, scope: 'all', program: null, end: end || null }
  const { effect, error, busy } = useEffectOf(userId, change)

  const save = async () => {
    if (!change) return
    setSaving(true)
    let err = '', warn = ''
    if (change.kind === 'project') {
      const r = await setPosition(userId, change.project, change.position, true)
      err = r.ok ? '' : r.error
      const missing = Object.entries(r.modules).filter(([, v]) => v === 'no_module_project').map(([m]) => MODULE_FA[m as keyof typeof MODULE_FA] ?? m)
      if (missing.length) warn = `سمت ثبت شد؛ این پروژه در ${missing.join(' و ')} هنوز تعریف نشده و نقشی آنجا داده نشد`
    } else if (change.kind === 'org') err = await setOrgPosition(userId, change)
    if (err) { setSaving(false); notify(err, 'bad'); return }
    await refreshPerson(userId)
    setSaving(false)
    notify(warn || 'سمت ثبت شد', warn ? 'warn' : 'ok')
    onDone()
  }

  return (
    <form className="uc-posform" onSubmit={(e) => { e.preventDefault(); void save() }}>
      <div className="uc-posform-row">
        <label htmlFor="uc-pf-pos">چه سمتی؟</label>
        <select id="uc-pf-pos" className="uc-select" value={key} onChange={(e) => setKey(e.target.value)} disabled={!loaded} autoFocus>
          <option value="">{loaded ? 'انتخاب سمت…' : 'بارگذاری…'}</option>
          {SIDES.map((s) => {
            const items = positions.filter((p) => p.active && (p.side ?? 'none') === s)
            return items.length > 0 && <optgroup key={s} label={s === 'none' ? 'سایر' : `${SIDE[s].label} (${SIDE[s].duty})`}>{items.map((p) => <option key={p.key} value={p.key}>{p.title}</option>)}</optgroup>
          })}
        </select>
        {chosen && <SideMark side={chosen.side} />}
        {chosen?.description && <span className="uc-eyebrow">{chosen.description}</span>}
      </div>
      <div className="uc-posform-row">
        <span className="uc-posform-label">کجا؟</span>
        {editing ? <b className="text-[13px]">{project ? project.project : org!.scope === 'all' ? 'کل سازمان' : org!.place}</b> : (
          <>
            <Segmented<Where> label="محدودهٔ سمت" value={where} onChange={setWhere} options={[{ value: 'project', label: 'یک پروژه' }, { value: 'program', label: 'یک طرح' }, { value: 'all', label: 'کل سازمان' }]} />
            {where === 'project' && <select className="uc-select" value={projectId} onChange={(e) => setProjectId(e.target.value)} aria-label="پروژه"><option value="">انتخاب پروژه…</option>{projectOptions.map((p) => <option key={p.id} value={p.id}>{p.label}{p.code ? ` · ${p.code}` : ''}</option>)}</select>}
            {where === 'program' && <select className="uc-select" value={programId} onChange={(e) => setProgramId(e.target.value)} aria-label="طرح"><option value="">انتخاب طرح…</option>{programOptions.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>}
          </>
        )}
        <span className="uc-eyebrow">{where === 'project' ? 'عضو تیم همان پروژه می‌شود.' : where === 'program' ? `${programId ? `هر ${faNum(inProgram)} پروژهٔ این طرح` : 'همهٔ پروژه‌های طرح'} و پروژه‌های آینده‌اش را پوشش می‌دهد، بدون عضویت در تیم پروژه‌ها.` : hasAll && !org ? 'سمت سازمانی فعلی‌اش با این سمت جایگزین می‌شود.' : 'همهٔ پروژه‌های سازمان، اکنون و آینده.'}</span>
      </div>
      {where !== 'project' && (
        <div className="uc-posform-row">
          <span className="uc-posform-label">تا چه تاریخی؟</span>
          <div style={{ width: 200 }}><ShamsiDate value={end} onChange={setEnd} clearable label="تاریخ پایان سمت" /></div>
          <span className="uc-eyebrow">{end ? 'پس از این روز خودبه‌خود برداشته می‌شود.' : 'خالی = بدون پایان'}</span>
        </div>
      )}
      {change && <EffectView effect={effect} error={error} busy={busy} rule={rule} />}
      <div className="flex flex-wrap items-center gap-2">
        <button type="submit" className="uc-btn uc-btn-primary" disabled={!change || saving || busy || !!error}>{saving ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} ثبت سمت</button>
        <button type="button" className="uc-btn" onClick={onDone} disabled={saving}>انصراف</button>
        <span className="uc-eyebrow">تا «ثبت سمت» را نزنید چیزی تغییر نمی‌کند.</span>
      </div>
    </form>
  )
}
