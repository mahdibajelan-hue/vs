import { useMemo, useState, type CSSProperties } from 'react'
import { Briefcase, Eye, EyeOff, Layers, Loader2, Pencil, Plus, Trash2 } from 'lucide-react'
import type { UcUser } from '../types'
import { useAccessData, useUserAccess } from '../lib/useAccessModel'
import { moduleGrantCount, permissionCell, ALL_ACTIONS } from '../lib/access'
import { compareRoles, MODULE_FA, removePosition, roleFa, SIDE, usePersonOverview, type PersonPosition, type Side } from '../lib/people'
import { useMasterDataStore } from '../../masterdata/store/useMasterDataStore'
import { useAccessStore } from '../../masterdata/store/useAccessStore'
import { faNum } from '../lib/format'
import { Badge, ConfirmDialog, EmptyState, useToast } from '../components/ui'
import { PositionDialog } from '../components/PositionDialog'
import { displayName } from '../lib/format'
import { OPEN_TO_ALL, ROLE_MODULE_KEY } from '../lib/useOpenModules'

/** a short side mark: colour strip + name; the colour is never the only cue */
export function SideMark({ side, compact = false }: { side: Side | null; compact?: boolean }) {
  if (!side) return <span className="uc-side is-none">جایگاه نامعلوم</span>
  return <span className="uc-side" style={{ '--side': SIDE[side].color } as CSSProperties} title={`${SIDE[side].label}: ${SIDE[side].duty}`}>{SIDE[side].label}{!compact && <small> · {SIDE[side].duty}</small>}</span>
}

const STATE_FA = { match: 'مطابق سمت', differs: 'دستی، متفاوت با سمت', missing: 'هنوز داده نشده', extra: 'نقش اضافه' } as const

/**
 * «سمت در پروژه‌ها»: the person's positions per project, with what each position gives in the modules compared with
 * what they hold today. Module roles follow the position automatically (usermgmt/006, 007).
 */
export function PositionsSection({ user }: { user: UcUser }) {
  const { data, error, reload } = usePersonOverview(user.id)
  const notify = useToast()
  const [editing, setEditing] = useState<PersonPosition | 'new' | null>(null)
  const [removing, setRemoving] = useState<PersonPosition | null>(null)
  const taken = useMemo(() => new Set((data?.positions ?? []).map((p) => p.projectId)), [data])
  const refreshAccess = () => {
    useMasterDataStore.setState({ teamLoaded: false })
    void useMasterDataStore.getState().ensureTeam()
    void useAccessStore.getState().fetchAll()
  }
  const extras = useMemo(() => {
    if (!data) return []
    const withPos = new Set(data.positions.map((p) => p.projectId))
    return data.moduleRoles.filter((r) => !r.projectId || !withPos.has(r.projectId))
  }, [data])

  return (
    <div className="flex flex-col gap-4">
      <section className="uc-card">
        <header className="uc-sec-head">
          <span className="uc-sec-ico"><Briefcase size={15} /></span>
          <div className="min-w-0 flex-1">
            <h2>سمت در پروژه‌ها</h2>
            <p>هر پروژه یک سمت. نقش هر ماژول (موانع، ریسک، اجرا، مصالح، تملک، نظارت) خودکار از همین سمت می‌آید و با تغییر سمت عوض می‌شود. نقشی که مدیر دستی داده «دستی» نشان داده می‌شود و دست نمی‌خورد.</p>
          </div>
          <button className="uc-btn uc-btn-sm uc-btn-primary" onClick={() => setEditing('new')} disabled={!data}><Plus size={13} /> افزودن سمت</button>
        </header>
        {error ? <p className="uc-note is-bad">{error}</p>
          : !data ? <div className="flex items-center gap-2 p-4 text-[12.5px]" style={{ color: 'var(--uc-muted)' }}><Loader2 size={14} className="animate-spin" /> بارگذاری سمت‌ها…</div>
          : data.positions.length === 0 ? (
            <EmptyState icon={<Briefcase size={20} />} title="در هیچ پروژه‌ای سمت ندارد"
              text={user.isAdmin ? 'مدیر سیستم به همهٔ پروژه‌ها دسترسی دارد، ولی برای امضا و تأیید در یک پروژه باید سمت داشته باشد.' : 'تا سمتی در تیم پروژه داده نشود، این فرد در ماژول‌های پروژه نقشی نمی‌گیرد.'} />
          ) : (
            <ul className="uc-pos-list">
              {data.positions.map((p, i) => <PositionRow key={`${p.projectId}-${i}`} pos={p} cmp={compareRoles(p, data.moduleRoles)} onEdit={() => setEditing(p)} onRemove={() => setRemoving(p)} />)}
            </ul>
          )}
        {data && extras.length > 0 && (
          <div className="uc-extras">
            <p className="uc-eyebrow">نقش در ماژول بدون سمت در همان پروژه</p>
            <div className="flex flex-wrap gap-1.5">{extras.map((r, i) => <Badge key={i} tone="direct" title={r.source === 'team' ? 'از تیم' : 'دستی'}>{MODULE_FA[r.module]}: {roleFa(r.role)} · {r.project || 'پروژهٔ نامشخص'}</Badge>)}</div>
          </div>
        )}
      </section>

      {editing && <PositionDialog userId={user.id} userName={displayName(user)} current={editing === 'new' ? undefined : editing} taken={taken} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload() }} />}
      {removing && (
        <ConfirmDialog tone="danger" title="حذف سمت از پروژه" confirmLabel="حذف سمت"
          description={<>سمت «{removing.title}» در «{removing.project}» حذف می‌شود و نقش‌هایی که این سمت در ماژول‌ها داده بود هم برداشته می‌شود. نقش‌های دستی دست نمی‌خورند.</>}
          onClose={() => setRemoving(null)}
          onConfirm={async () => {
            const r = await removePosition(user.id, removing.projectId)
            notify(r.ok ? 'سمت حذف شد' : r.error, r.ok ? 'ok' : 'bad')
            setRemoving(null)
            if (r.ok) { reload(); refreshAccess() }
          }} />
      )}
    </div>
  )
}

/** «چه می‌بیند و چرا»: every module the person can open and where that comes from */
export function SeenSection({ user, onAccess }: { user: UcUser; onAccess: () => void }) {
  const { modules } = useAccessData()
  const access = useUserAccess(user.id)
  const { data: ov } = usePersonOverview(user.id)
  // project-module roles (mostly from the position) open a module just like the permission matrix does
  const byPosition = useMemo(() => {
    const m = new Map<string, string[]>()
    for (const r of ov?.moduleRoles ?? []) {
      const key = ROLE_MODULE_KEY[r.module]
      const text = `${roleFa(r.role)}${r.project ? ` در ${r.project}` : ''}${r.source === 'manual' ? ' (دستی)' : ''}`
      m.set(key, [...(m.get(key) ?? []), text])
    }
    const sv = (ov?.signing ?? []).filter((s) => s.kind === 'supervision')
    if (sv.length) m.set('supervision', [...(m.get('supervision') ?? []), ...sv.map((s) => `${s.label} در ${s.project}`)])
    for (const k of Object.keys(OPEN_TO_ALL)) if (!m.has(k)) m.set(k, [])
    return m
  }, [ov])
  const seen = useMemo(() => {
    const active = modules.filter((m) => m.isActive)
    return active.map((m) => {
      const blocked = access.blockedModules.has(m.key)
      const view = permissionCell(access.permCtx, m.key, 'view')
      const grants = moduleGrantCount(access.permCtx, m.key)
      const pos = byPosition.get(m.key as string)
      const matrix = view.source === 'direct' ? 'استثنای دستی' : view.source === 'denied' ? 'استثنا: ممنوع' : view.roleNames.length ? `قالب: ${view.roleNames.join('، ')}` : ''
      const why = user.isAdmin ? '' : blocked ? 'بسته شده برای این فرد' : OPEN_TO_ALL[m.key as string] ? OPEN_TO_ALL[m.key as string] : pos ? `از سمت: ${pos.join('؛ ')}` : matrix
      const open = user.isAdmin || (!blocked && (view.granted || !!pos))
      const source = user.isAdmin ? 'admin' : blocked ? 'blocked' : pos && !view.granted ? 'role' : view.source
      return { key: m.key as string, label: m.labelFa, open, grants: user.isAdmin ? ALL_ACTIONS.length : grants, why, source, fromPosition: !!pos }
    }).sort((a, b) => Number(b.open) - Number(a.open) || Number(b.fromPosition) - Number(a.fromPosition) || b.grants - a.grants)
  }, [modules, access, user.isAdmin, byPosition])
  const openCount = seen.filter((s) => s.open).length

  return (
      <section className="uc-card">
        <header className="uc-sec-head">
          <span className="uc-sec-ico"><Eye size={15} /></span>
          <div className="min-w-0 flex-1">
            <h2>چه می‌بیند و چرا</h2>
            <p>{user.isAdmin ? 'مدیر سیستم است و همهٔ ماژول‌ها برایش باز است.' : `${faNum(openCount)} ماژول از ${faNum(seen.length)} برایش باز است؛ کنار هر کدام منشأ آن آمده است.`}</p>
          </div>
          <button className="uc-btn uc-btn-sm" onClick={onAccess}><Layers size={13} /> تغییر دسترسی</button>
        </header>
        <ul className="uc-seen">
          {seen.map((m) => (
            <li key={m.key} className={m.open ? 'is-open' : 'is-shut'}>
              <span className="uc-seen-ico" aria-hidden>{m.open ? <Eye size={13} /> : <EyeOff size={13} />}</span>
              <span className="min-w-0 flex-1 truncate">{m.label}</span>
              {m.open && !m.fromPosition && <span className="uc-seen-meter" aria-label={`${faNum(m.grants)} از ${faNum(ALL_ACTIONS.length)} عمل`}><i style={{ width: `${(m.grants / ALL_ACTIONS.length) * 100}%` }} /></span>}
              <span className={`uc-seen-why is-${m.source}`} title={m.why || undefined}>{m.why || (m.open ? '' : 'بدون دسترسی')}</span>
            </li>
          ))}
        </ul>
      </section>
  )
}

function PositionRow({ pos, cmp, onEdit, onRemove }: { pos: PersonPosition; cmp: ReturnType<typeof compareRoles>; onEdit: () => void; onRemove: () => void }) {
  const side = pos.side
  return (
    <li className="uc-pos" style={{ '--side': side ? SIDE[side].color : 'var(--uc-line-2)' } as CSSProperties}>
      <div className="uc-pos-main">
        <p className="uc-pos-project">{pos.project}{pos.code && <span dir="ltr" className="uc-eyebrow"> · {pos.code}</span>}</p>
        <p className="uc-pos-title">{pos.title}</p>
        <div className="flex flex-wrap items-center gap-1.5">
          <SideMark side={side} />
          {pos.tier && <span className="uc-eyebrow">{pos.tier === 'senior' ? 'سطح عالی' : 'سطح کارگاهی'}</span>}
          {pos.key === 'other' && <Badge tone="warn">سمت تعیین نشده</Badge>}
        </div>
        <div className="mt-1 flex gap-1.5">
          <button className="uc-btn uc-btn-sm" onClick={onEdit}><Pencil size={12} /> {pos.key === 'other' ? 'تعیین سمت' : 'تغییر سمت'}</button>
          <button className="uc-btn uc-btn-sm uc-btn-ghost" onClick={onRemove} aria-label={`حذف سمت در ${pos.project}`}><Trash2 size={12} /></button>
        </div>
      </div>
      <div className="uc-pos-roles">
        {cmp.length === 0 ? <span className="uc-eyebrow">این سمت در ماژول‌ها نقشی نمی‌دهد</span> : cmp.map((c, i) => (
          <span key={i} className={`uc-role is-${c.state}`} title={STATE_FA[c.state] + (c.state === 'differs' ? ` (سمت می‌دهد: ${roleFa(c.want)})` : '')}>
            <b>{MODULE_FA[c.module]}</b> {c.state === 'missing' ? roleFa(c.want) : roleFa(c.have)}
            {c.state !== 'match' && <small>{STATE_FA[c.state]}</small>}
          </span>
        ))}
      </div>
    </li>
  )
}
