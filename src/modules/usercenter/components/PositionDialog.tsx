import { useMemo, useState, type CSSProperties } from 'react'
import { Check, Loader2 } from 'lucide-react'
import { Modal } from '../../../components/common/Modal'
import { useMasterDataStore } from '../../masterdata/store/useMasterDataStore'
import { useAccessStore } from '../../masterdata/store/useAccessStore'
import { MODULE_FA, ROLE_MODULES, roleFa, setPosition, SIDE, useCatalog, type PersonPosition, type Side } from '../lib/people'
import { useToast } from './ui'

const SIDES: Side[] = ['contractor', 'consultant', 'employer']

/**
 * One question asked once: «in this project, what is this person?». The project, then the position (grouped by side,
 * since the side decides whether they enter, verify or approve), then a preview of the module roles that follow.
 */
export function PositionDialog({ userId, userName, current, taken, onClose, onSaved }: {
  userId: string
  userName: string
  /** the position being changed; absent when adding one */
  current?: PersonPosition
  /** projects the person already holds a position on (not offered again when adding) */
  taken: Set<string>
  onClose: () => void
  onSaved: () => void
}) {
  const notify = useToast()
  const projects = useMasterDataStore((s) => s.projects)
  const { positions, map, loaded } = useCatalog()
  const [projectId, setProjectId] = useState(current?.projectId ?? '')
  const [key, setKey] = useState(current?.key && current.key !== 'other' ? current.key : '')
  const [apply, setApply] = useState(true)
  const [busy, setBusy] = useState(false)

  const options = useMemo(() => projects
    .filter((p) => current ? p.id === current.projectId : !taken.has(p.id))
    .map((p) => ({ id: p.id, label: p.shortName || p.officialName || p.projectCode || 'پروژهٔ بی‌نام', code: p.projectCode }))
    .sort((a, b) => a.label.localeCompare(b.label, 'fa')), [projects, taken, current])
  const chosen = positions.find((p) => p.key === key)
  const gives = key ? map[key] ?? {} : {}

  const save = async () => {
    if (!projectId || !key) return
    setBusy(true)
    const res = await setPosition(userId, projectId, key, apply)
    setBusy(false)
    if (!res.ok) { notify(res.error, 'bad'); return }
    const noProject = Object.entries(res.modules).filter(([, v]) => v === 'no_module_project').map(([m]) => MODULE_FA[m as keyof typeof MODULE_FA] ?? m)
    notify(noProject.length ? `سمت ثبت شد؛ این پروژه در ${noProject.join(' و ')} هنوز تعریف نشده و نقشی آنجا داده نشد` : 'سمت ثبت شد و نقش‌ها اعمال شد', noProject.length ? 'warn' : 'ok')
    // the team and the access roles changed: refresh what the rest of the profile reads
    useMasterDataStore.setState({ teamLoaded: false })
    void useMasterDataStore.getState().ensureTeam()
    void useAccessStore.getState().fetchAll()
    onSaved()
  }

  return (
    <Modal panelClassName="uc-modal" title={current ? 'تغییر سمت در پروژه' : 'افزودن سمت در پروژه'} subtitle={`${userName} — در هر پروژه یک سمت؛ نقش‌های ماژول‌ها از همین سمت گرفته می‌شود.`} onClose={() => !busy && onClose()} width="max-w-2xl" isDirty={!!key && key !== current?.key}>
      <div className="flex flex-col gap-4">
        <label>
          <span className="uc-label">پروژه</span>
          <select className="uc-select" value={projectId} disabled={!!current} onChange={(e) => setProjectId(e.target.value)}>
            <option value="">انتخاب پروژه…</option>
            {options.map((p) => <option key={p.id} value={p.id}>{p.label}{p.code ? ` · ${p.code}` : ''}</option>)}
          </select>
        </label>

        <fieldset className="uc-pos-pick">
          <legend className="uc-label">سمت</legend>
          {!loaded ? <span className="uc-eyebrow"><Loader2 size={13} className="animate-spin" /> بارگذاری سمت‌ها…</span> : SIDES.map((side) => (
            <div key={side} className="uc-pos-group" style={{ '--side': SIDE[side].color } as CSSProperties}>
              <p><b>{SIDE[side].label}</b> <small>{SIDE[side].duty}</small></p>
              <div className="flex flex-wrap gap-1.5">
                {positions.filter((p) => p.side === side && p.active).map((p) => (
                  <button key={p.key} type="button" className="uc-pos-opt" aria-pressed={key === p.key} onClick={() => setKey(p.key)} title={p.description}>
                    {key === p.key && <Check size={13} aria-hidden />} {p.title}
                    <small>{p.tier === 'senior' ? 'عالی' : p.tier === 'site' ? 'کارگاهی' : ''}</small>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </fieldset>

        {chosen && (
          <div className="uc-pos-preview">
            <p className="uc-eyebrow">این سمت در ماژول‌ها می‌دهد:</p>
            <div className="flex flex-wrap gap-1.5">
              {ROLE_MODULES.map((m) => <span key={m} className={`uc-role ${gives[m] ? 'is-match' : 'is-missing'}`}><b>{MODULE_FA[m]}</b> {gives[m] ? roleFa(gives[m]!) : 'بدون نقش'}</span>)}
            </div>
            <label className="mt-1 flex items-start gap-2 text-[12.5px]">
              <input type="checkbox" checked={apply} onChange={(e) => setApply(e.target.checked)} />
              <span>نقش‌های ماژول‌ها و دسترسی جایگاه «{chosen.side ? SIDE[chosen.side].label : '—'}» هم اعمال شود <small className="uc-eyebrow block">نقشی که پیش‌تر دستی داده شده، دست نمی‌خورد.</small></span>
            </label>
          </div>
        )}

        <div className="flex justify-end gap-2">
          <button className="uc-btn" onClick={onClose} disabled={busy}>انصراف</button>
          <button className="uc-btn uc-btn-primary" onClick={() => void save()} disabled={busy || !projectId || !key}>{busy ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} ثبت سمت</button>
        </div>
      </div>
    </Modal>
  )
}
