import { useMemo, type CSSProperties } from 'react'
import { Briefcase, Eye, EyeOff, FileSignature, Layers, Loader2, ShieldCheck } from 'lucide-react'
import type { UcUser } from '../types'
import { useAccessData, useUserAccess } from '../lib/useAccessModel'
import { moduleGrantCount, permissionCell, ALL_ACTIONS } from '../lib/access'
import { compareRoles, MODULE_FA, roleFa, SIDE, usePersonOverview, type PersonPosition, type Side } from '../lib/people'
import { faNum } from '../lib/format'
import { Badge, EmptyState } from '../components/ui'

/** a short side mark: colour strip + name; the colour is never the only cue */
export function SideMark({ side, compact = false }: { side: Side | null; compact?: boolean }) {
  if (!side) return <span className="uc-side is-none">جایگاه نامعلوم</span>
  return <span className="uc-side" style={{ '--side': SIDE[side].color } as CSSProperties} title={`${SIDE[side].label}: ${SIDE[side].duty}`}>{SIDE[side].label}{!compact && <small> · {SIDE[side].duty}</small>}</span>
}

const STATE_FA = { match: 'مطابق سمت', differs: 'دستی، متفاوت با سمت', missing: 'هنوز داده نشده', extra: 'نقش اضافه' } as const

/**
 * «خلاصه و چه می‌بیند»: the person's positions per project (with what each position gives in the modules, compared
 * with what they hold today), then every module they can open and where that comes from, then signing duties.
 */
export function SummaryTab({ user, onAccess }: { user: UcUser; onAccess: () => void }) {
  const { data, error } = usePersonOverview(user.id)
  const { modules } = useAccessData()
  const access = useUserAccess(user.id)

  const seen = useMemo(() => {
    const active = modules.filter((m) => m.isActive)
    return active.map((m) => {
      const blocked = access.blockedModules.has(m.key)
      const view = permissionCell(access.permCtx, m.key, 'view')
      const grants = moduleGrantCount(access.permCtx, m.key)
      const why = user.isAdmin ? '' : blocked ? 'بسته شده برای این فرد' : view.source === 'direct' ? 'استثنای دستی' : view.source === 'denied' ? 'استثنا: ممنوع' : view.roleNames.length ? `قالب: ${view.roleNames.join('، ')}` : ''
      const open = user.isAdmin || (!blocked && view.granted)
      return { key: m.key as string, label: m.labelFa, open, grants: user.isAdmin ? ALL_ACTIONS.length : grants, why, source: user.isAdmin ? 'admin' : blocked ? 'blocked' : view.source }
    }).sort((a, b) => Number(b.open) - Number(a.open) || b.grants - a.grants)
  }, [modules, access, user.isAdmin])
  const openCount = seen.filter((s) => s.open).length

  const extras = useMemo(() => {
    if (!data) return []
    const withPos = new Set(data.positions.map((p) => p.projectId))
    return data.moduleRoles.filter((r) => !r.projectId || !withPos.has(r.projectId))
  }, [data])

  return (
    <div className="flex flex-col gap-4">
      {/* ---------------------------------------------------------------- positions */}
      <section className="uc-card">
        <header className="uc-sec-head">
          <span className="uc-sec-ico"><Briefcase size={15} /></span>
          <div className="min-w-0 flex-1">
            <h2>سمت در پروژه‌ها</h2>
            <p>هر پروژه یک سمت؛ نقش‌های هر ماژول از همین سمت گرفته می‌شود. نقشی که با سمت نمی‌خواند «دستی» است.</p>
          </div>
        </header>
        {error ? <p className="uc-note is-bad">{error}</p>
          : !data ? <div className="flex items-center gap-2 p-4 text-[12.5px]" style={{ color: 'var(--uc-muted)' }}><Loader2 size={14} className="animate-spin" /> بارگذاری سمت‌ها…</div>
          : data.positions.length === 0 ? (
            <EmptyState icon={<Briefcase size={20} />} title="در هیچ پروژه‌ای سمت ندارد"
              text={user.isAdmin ? 'مدیر سیستم به همهٔ پروژه‌ها دسترسی دارد، ولی برای امضا و تأیید در یک پروژه باید سمت داشته باشد.' : 'تا سمتی در تیم پروژه داده نشود، این فرد در ماژول‌های پروژه نقشی نمی‌گیرد.'} />
          ) : (
            <ul className="uc-pos-list">
              {data.positions.map((p, i) => <PositionRow key={`${p.projectId}-${i}`} pos={p} cmp={compareRoles(p, data.moduleRoles)} />)}
            </ul>
          )}
        {data && extras.length > 0 && (
          <div className="uc-extras">
            <p className="uc-eyebrow">نقش در ماژول بدون سمت در همان پروژه</p>
            <div className="flex flex-wrap gap-1.5">{extras.map((r, i) => <Badge key={i} tone="direct" title={r.source === 'team' ? 'از تیم' : 'دستی'}>{MODULE_FA[r.module]}: {roleFa(r.role)} · {r.project || 'پروژهٔ نامشخص'}</Badge>)}</div>
          </div>
        )}
      </section>

      {/* ---------------------------------------------------------------- what this person sees */}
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
              {m.open && <span className="uc-seen-meter" aria-label={`${faNum(m.grants)} از ${faNum(ALL_ACTIONS.length)} عمل`}><i style={{ width: `${(m.grants / ALL_ACTIONS.length) * 100}%` }} /></span>}
              <span className={`uc-seen-why is-${m.source}`}>{m.why || (m.open ? '' : 'بدون دسترسی')}</span>
            </li>
          ))}
        </ul>
      </section>

      {/* ---------------------------------------------------------------- signing */}
      <section className="uc-card">
        <header className="uc-sec-head">
          <span className="uc-sec-ico"><FileSignature size={15} /></span>
          <div className="min-w-0 flex-1">
            <h2>امضا و تأییدها</h2>
            <p>جاهایی که نام این فرد به‌عنوان امضاکننده یا عضو نظارت ثبت شده است.</p>
          </div>
        </header>
        {!data ? null : data.signing.length === 0 && data.projectRoles.length === 0 ? (
          <p className="uc-note">امضاکنندهٔ ثابتی برای این فرد ثبت نشده است.</p>
        ) : (
          <div className="flex flex-wrap gap-1.5 px-4 pb-4">
            {data.signing.map((s, i) => <Badge key={`s${i}`} tone="info">{s.kind === 'pssr' ? 'PSSR' : 'نظارت'}: {s.label} · {s.project}</Badge>)}
            {data.projectRoles.map((r, i) => <Badge key={`r${i}`}><ShieldCheck size={11} /> {r.name} · {r.project}</Badge>)}
          </div>
        )}
      </section>
    </div>
  )
}

function PositionRow({ pos, cmp }: { pos: PersonPosition; cmp: ReturnType<typeof compareRoles> }) {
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
