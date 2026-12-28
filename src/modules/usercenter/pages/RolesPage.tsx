import { useState, type CSSProperties } from 'react'
import { Check, Loader2, Plus, RefreshCw, Scale, Users } from 'lucide-react'
import { supabase } from '../../../lib/supabaseClient'
import '../usercenter.css'
import { ALL_ACTIONS } from '../lib/access'
import { MODULE_FA, ROLE_MODULES, roleFa, SIDE, syncSideRoles, useCatalog, type RoleModule, type Side, type SideDef } from '../lib/people'
import { ConfirmDialog, ToastProvider, useToast } from '../components/ui'
import { PositionAccess } from './PositionAccess'
import { faNum } from '../lib/format'

/** the roles each module accepts (the check constraints of its table) */
const MODULE_ROLES: Record<RoleModule, string[]> = {
  issues: ['admin', 'pursuer', 'approver'],
  risk: ['project_manager', 'risk_manager', 'risk_owner', 'team_member', 'management'],
  landacq: ['executive', 'project_manager', 'employer_legal', 'consultant', 'contractor'],
  execution: ['approver', 'manager', 'employer', 'planner', 'supervision', 'site_head', 'consultant', 'contractor', 'claims', 'payment', 'viewer', 'designer'],
  materials: ['manager', 'employer', 'controller', 'consultant', 'inspector', 'storekeeper', 'contractor'],
}
const SIDES: Side[] = ['contractor', 'consultant', 'employer']

/**
 * «سمت‌ها و دسترسی‌ها»: the rules every person file follows — what each side may do in the project modules, and what
 * each position gives in each module. Edited here once instead of person by person in every module.
 */
export function RolesPage() {
  return <ToastProvider><div className="uc-root min-h-0 flex-1 overflow-y-auto px-3 py-5 sm:px-6" dir="rtl"><RolesBody /></div></ToastProvider>
}

function RolesBody() {
  const notify = useToast()
  const { positions, sides, map, loaded, reload } = useCatalog()
  const [busy, setBusy] = useState('')
  const [confirmSync, setConfirmSync] = useState(false)

  const saveSide = async (s: SideDef, actions: string[]) => {
    setBusy(`side:${s.key}`)
    const { error } = await supabase.from('um_sides').update({ actions }).eq('key', s.key)
    const r = error ? null : await syncSideRoles(false)
    setBusy('')
    notify(error || !r?.ok ? 'ذخیره نشد؛ دسترسی مدیر سیستم لازم است' : `کارهای جایگاه ${s.title} ذخیره شد`, error || !r?.ok ? 'bad' : 'ok')
    void reload()
  }
  const setCell = async (position: string, module: RoleModule, role: string) => {
    setBusy(`${position}:${module}`)
    const { error } = role
      ? await supabase.from('um_position_module_roles').upsert({ position_key: position, module, module_role: role })
      : await supabase.from('um_position_module_roles').delete().eq('position_key', position).eq('module', module)
    setBusy('')
    if (error) notify('ذخیره نشد؛ دسترسی مدیر سیستم لازم است', 'bad')
    void reload()
  }
  const setPositionField = async (key: string, patch: Record<string, unknown>) => {
    const { error } = await supabase.from('um_positions').update(patch).eq('key', key)
    if (error) notify('ذخیره نشد', 'bad')
    void reload()
  }
  const [newTitle, setNewTitle] = useState<string | null>(null)
  const addPosition = async () => {
    const title = (newTitle ?? '').trim()
    if (!title) return
    setNewTitle(null)
    const key = `pos_${Date.now().toString(36)}`
    const { error } = await supabase.from('um_positions').insert({ key, title, side: null, tier: 'site', sort: 500 })
    notify(error ? 'سمت ساخته نشد' : 'سمت ساخته شد؛ جایگاه و نقش‌هایش را تعیین کنید', error ? 'bad' : 'ok')
    void reload()
  }

  if (!loaded) return <div className="flex justify-center p-10"><Loader2 className="animate-spin" /></div>

  return (
    <div className="uc-rise mx-auto flex w-full max-w-[1280px] flex-col gap-5">
      <header>
        <h1 className="m-0 text-[22px] font-extrabold">سمت‌ها و دسترسی‌ها</h1>
        <p className="m-0 mt-1 text-[13px]" style={{ color: 'var(--uc-ink-2)' }}>سمت هر کس در تیم پروژه تعیین می‌کند چه ماژول‌هایی برایش باز باشد و در هر کدام چه کاری بکند. یک بار این‌جا تنظیم می‌شود، نه نفربه‌نفر.</p>
      </header>

      <PositionAccess positions={positions} roles={map} reloadPositions={reload} />

      <details className="uc-card uc-advanced">
        <summary className="uc-sec-head" style={{ cursor: 'pointer' }}>
          <span className="uc-sec-ico"><Scale size={15} /></span>
          <div className="min-w-0 flex-1"><h2>پیشرفته: نقش در پنج ماژول نقش‌دار</h2><p>{ROLE_MODULES.map((m) => MODULE_FA[m]).join('، ')} علاوه بر سطح بالا، نقش خودشان را هم دارند (مثلاً «مالک ریسک» یا «پیگیر»). این نقش‌ها هم از سمت خوانده می‌شود.</p></div>
        </summary>
        <div className="flex flex-col gap-5 p-3 pt-0">
      <section className="uc-card">
        <header className="uc-sec-head">
          <span className="uc-sec-ico"><Scale size={15} /></span>
          <div className="min-w-0 flex-1">
            <h2>کار هر جایگاه</h2>
            <p>پیمانکار داده وارد می‌کند، مشاور بررسی و صحه‌گذاری می‌کند و کارفرما تصویب می‌کند. این کارها به‌عنوان دسترسی پیش‌فرض در ماژول‌های {ROLE_MODULES.map((m) => MODULE_FA[m]).join('، ')} داده می‌شود.</p>
          </div>
          <button className="uc-btn uc-btn-sm" onClick={() => setConfirmSync(true)} disabled={!!busy}><Users size={13} /> اعمال به همهٔ افراد</button>
        </header>
        <div className="grid gap-3 px-4 pb-4 lg:grid-cols-3">
          {SIDES.map((k) => {
            const s = sides.find((x) => x.key === k)
            if (!s) return null
            return <SideCard key={k} side={s} busy={busy === `side:${k}`} onSave={(a) => void saveSide(s, a)} />
          })}
        </div>
      </section>

      {/* ---------------------------------------------------------------- positions × modules */}
      <section className="uc-card">
        <header className="uc-sec-head">
          <span className="uc-sec-ico"><RefreshCw size={15} /></span>
          <div className="min-w-0 flex-1">
            <h2>سمت ← نقش در ماژول‌ها</h2>
            <p>وقتی برای کسی سمتی ثبت می‌شود، همین نقش‌ها در ماژول‌ها به او داده می‌شود. تغییر این جدول روی سمت‌های تازه اثر دارد؛ سمت‌های قبلی با «تغییر سمت» در پروندهٔ فرد به‌روز می‌شوند.</p>
          </div>
          <button className="uc-btn uc-btn-sm" onClick={() => setNewTitle('')}><Plus size={13} /> سمت تازه</button>
        </header>
        {newTitle !== null && (
          <form className="flex flex-wrap items-center gap-2 px-4 pb-3" onSubmit={(e) => { e.preventDefault(); void addPosition() }}>
            <input autoFocus className="uc-input" style={{ maxWidth: 360 }} value={newTitle} onChange={(e) => setNewTitle(e.target.value)} placeholder="نام سمت، مثلاً «کارشناس HSE کارفرما»" aria-label="نام سمت تازه" />
            <button className="uc-btn uc-btn-sm uc-btn-primary" type="submit" disabled={!newTitle.trim()}><Check size={13} /> ساختن</button>
            <button className="uc-btn uc-btn-sm uc-btn-ghost" type="button" onClick={() => setNewTitle(null)}>انصراف</button>
          </form>
        )}
        <div className="overflow-x-auto border-t" style={{ borderColor: 'var(--uc-line)' }}>
          <table className="uc-table uc-roles-table">
            <thead>
              <tr><th>سمت</th><th>جایگاه</th><th>سطح</th>{ROLE_MODULES.map((m) => <th key={m}>{MODULE_FA[m]}</th>)}</tr>
            </thead>
            <tbody>
              {positions.map((p) => (
                <tr key={p.key} style={{ '--side': p.side ? SIDE[p.side].color : 'var(--uc-line-2)' } as CSSProperties}>
                  <td className="uc-roles-pos"><b>{p.title}</b>{!p.active && <small> (غیرفعال)</small>}</td>
                  <td>
                    <select className="uc-select uc-select-sm" value={p.side ?? ''} disabled={p.key === 'other'} onChange={(e) => void setPositionField(p.key, { side: e.target.value || null })} aria-label={`جایگاه ${p.title}`}>
                      <option value="">—</option>{SIDES.map((s) => <option key={s} value={s}>{SIDE[s].label}</option>)}
                    </select>
                  </td>
                  <td>
                    <select className="uc-select uc-select-sm" value={p.tier ?? ''} disabled={p.key === 'other'} onChange={(e) => void setPositionField(p.key, { tier: e.target.value || null })} aria-label={`سطح ${p.title}`}>
                      <option value="">—</option><option value="site">کارگاهی</option><option value="senior">عالی</option>
                    </select>
                  </td>
                  {ROLE_MODULES.map((m) => (
                    <td key={m}>
                      <select className="uc-select uc-select-sm" value={map[p.key]?.[m] ?? ''} disabled={p.key === 'other' || busy === `${p.key}:${m}`} onChange={(e) => void setCell(p.key, m, e.target.value)} aria-label={`${p.title} در ${MODULE_FA[m]}`}>
                        <option value="">بدون نقش</option>{MODULE_ROLES[m].map((r) => <option key={r} value={r}>{roleFa(r)}</option>)}
                      </select>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

        </div>
      </details>

      {confirmSync && (
        <ConfirmDialog tone="primary" title="اعمال دسترسی جایگاه‌ها به همهٔ افراد" confirmLabel="اعمال کن"
          description="هر کس در تیم یک پروژه سمتی با جایگاه پیمانکار، مشاور یا کارفرما دارد، قالب دسترسی همان جایگاه را می‌گیرد؛ قالب جایگاهی که دیگر در هیچ پروژه‌ای ندارد برداشته می‌شود. قالب‌ها و استثناهای دیگر دست نمی‌خورند."
          onClose={() => setConfirmSync(false)}
          onConfirm={async () => {
            const r = await syncSideRoles(true)
            setConfirmSync(false)
            notify(r.ok ? `${faNum(r.added)} قالب داده شد و ${faNum(r.removed)} قالب برداشته شد` : r.error, r.ok ? 'ok' : 'bad')
          }} />
      )}
    </div>
  )
}

function SideCard({ side, busy, onSave }: { side: SideDef; busy: boolean; onSave: (actions: string[]) => void }) {
  const [actions, setActions] = useState<string[]>(side.actions)
  const dirty = [...actions].sort().join() !== [...side.actions].sort().join()
  return (
    <div className="uc-side-card" style={{ '--side': SIDE[side.key].color } as CSSProperties}>
      <p className="uc-side-card-title"><b>{side.title}</b> <small>{side.duty}</small></p>
      <div className="flex flex-wrap gap-1.5">
        {ALL_ACTIONS.map((a) => (
          <button key={a.action} type="button" className="uc-pos-opt" aria-pressed={actions.includes(a.action)} onClick={() => setActions((x) => x.includes(a.action) ? x.filter((y) => y !== a.action) : [...x, a.action])}>
            {actions.includes(a.action) && <Check size={12} aria-hidden />} {a.label}
          </button>
        ))}
      </div>
      {dirty && <button className="uc-btn uc-btn-sm uc-btn-primary self-start" disabled={busy} onClick={() => onSave(actions)}>{busy ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />} ذخیره</button>}
    </div>
  )
}
