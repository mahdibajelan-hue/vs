import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react'
import { Check, Eye, Loader2, Plus, Power, Table2, TrendingDown, TrendingUp } from 'lucide-react'
import { supabase } from '../../../lib/supabaseClient'
import { useAuthStore } from '../../../store/useAuthStore'
import { roleFa, SIDE, type PositionDef, type RoleModule, type Side } from '../lib/people'
import { ConfirmDialog, Drawer, Popover, useToast } from '../components/ui'
import { faNum } from '../lib/format'
import { innerRole, isLevel, LEVEL, LEVELS, moduleLevels, type Level } from '../lib/levels'
import { BY_OWN, RULE_MODULES, useModuleRules } from '../lib/rules'
import { useTruth } from '../lib/truth'
import { ModuleRule } from '../components/ModuleRule'

/** the modules in the order people think of them; «دفاتر» (open to all) and «مدیریت کاربران» (admins) are not in the table */
const GROUPS: { title: string; keys: string[] }[] = [
  { title: 'مهندسی و اجرا', keys: ['basicdesign', 'engineering', 'execution', 'material', 'landacq'] },
  { title: 'برنامه و کنترل', keys: ['scheduling', 'change', 'issues', 'risk', 'reporting', 'stagegate'] },
  { title: 'قرارداد و مالی', keys: ['statements', 'finance', 'estimator', 'delivery'] },
  { title: 'کیفیت و راه‌اندازی', keys: ['weldqc', 'testing', 'stationpiping', 'pipepulse', 'pssr'] },
  { title: 'دیجیتال و مسیر', keys: ['pipelinedigitaltwin', 'routeplanner'] },
  { title: 'سازمانی', keys: ['executive', 'stakeholders', 'missions', 'supervision', 'competency'] },
]
const OUTSIDE = new Set(['admin', 'office', 'correspondence'])
const SIDES: (Side | 'none')[] = ['employer', 'consultant', 'contractor', 'none']
const sideLabel = (s: Side | 'none') => (s === 'none' ? 'سایر' : SIDE[s].label)
const sideColor = (s: Side | 'none') => (s === 'none' ? 'var(--uc-line-2)' : SIDE[s].color)

interface Impact { user_id: string; full_name: string; positions: string[]; gains: string[]; losses: string[] }

/**
 * «سمت‌ها و دسترسی‌ها»: one table, a row per module and a column per position (by side). Each cell is the level the
 * position gets in that module; a person holding the position in a project team gets it. Exceptions per person stay in
 * their file. The rule applies once the admin turns it on, after seeing who gains and who loses.
 */
export function PositionAccess({ positions, roles, reloadPositions }: { positions: PositionDef[]; roles: Record<string, Partial<Record<RoleModule, string>>>; reloadPositions: () => Promise<void> | void }) {
  const notify = useToast()
  const me = useAuthStore((s) => s.profile?.id ?? null)
  const [modules, setModules] = useState<{ key: string; label: string }[]>([])
  const [cells, setCells] = useState<Record<string, Level>>({})
  const [enforce, setEnforce] = useState<boolean | null>(null)
  const [busy, setBusy] = useState('')
  const [impact, setImpact] = useState<Impact[] | null>(null)
  const [confirm, setConfirm] = useState(false)
  const [adding, setAdding] = useState<{ title: string; side: Side | ''; copy: string } | null>(null)

  const load = useCallback(async () => {
    const [m, a, c] = await Promise.all([
      supabase.from('rasta_modules').select('key, label_fa, is_active').eq('is_active', true),
      supabase.from('um_position_access').select('position_key, module_key, level'),
      supabase.from('um_config').select('value').eq('key', 'position_access').maybeSingle(),
    ])
    setModules(((m.data ?? []) as { key: string; label_fa: string }[]).filter((x) => !OUTSIDE.has(x.key)).map((x) => ({ key: x.key, label: x.label_fa })))
    const map: Record<string, Level> = {}
    for (const r of (a.data ?? []) as { position_key: string; module_key: string; level: string }[]) if (isLevel(r.level)) map[`${r.position_key}|${r.module_key}`] = r.level
    setCells(map)
    setEnforce(!!(c.data as { value?: { enforce?: boolean } } | null)?.value?.enforce)
  }, [])
  const ruled = useModuleRules((s) => s.on)
  const loadRules = useModuleRules((s) => s.load)
  useEffect(() => { void load(); void loadRules() }, [load, loadRules, enforce])

  const cols = useMemo(() => {
    const act = positions.filter((p) => p.active)
    return SIDES.map((s) => ({ side: s, items: act.filter((p) => (p.side ?? 'none') === s) })).filter((g) => g.items.length)
  }, [positions])
  const flat = cols.flatMap((g) => g.items)
  const rows = useMemo(() => {
    const known = new Set(GROUPS.flatMap((g) => g.keys))
    const byKey = new Map(modules.map((m) => [m.key, m]))
    const out = GROUPS.map((g) => ({ title: g.title, items: g.keys.map((k) => byKey.get(k)).filter(Boolean) as { key: string; label: string }[] }))
    const rest = modules.filter((m) => !known.has(m.key))
    if (rest.length) out.push({ title: 'سایر ماژول‌ها', items: rest })
    return out.filter((g) => g.items.length)
  }, [modules])
  const labels = useMemo(() => Object.fromEntries(modules.map((m) => [m.key, m.label])), [modules])
  const level = (p: string, m: string): Level => cells[`${p}|${m}`] ?? 'none'
  const openCount = (p: string) => modules.filter((m) => level(p, m.key) !== 'none').length

  const setLevel = async (p: PositionDef, m: { key: string; label: string }, lv: Level) => {
    const k = `${p.key}|${m.key}`
    const before = cells[k]
    setCells((c) => ({ ...c, [k]: lv }))
    setBusy(k)
    const { error } = await supabase.from('um_position_access').upsert({ position_key: p.key, module_key: m.key, level: lv, updated_at: new Date().toISOString(), updated_by: me })
    setBusy('')
    useTruth.setState({ by: {} }) // what was read before this change no longer holds
    if (error) { setCells((c) => ({ ...c, [k]: before ?? 'none' })); notify('ذخیره نشد؛ دسترسی مدیر سیستم لازم است', 'bad') }
  }

  const addPosition = async () => {
    if (!adding?.title.trim()) return
    const key = `pos_${Date.now().toString(36)}`
    setBusy('add')
    const { error } = await supabase.from('um_positions').insert({ key, title: adding.title.trim(), side: adding.side || null, tier: 'site', sort: 500, active: true })
    if (!error && adding.copy) {
      const rowsToCopy = modules.map((m) => ({ position_key: key, module_key: m.key, level: level(adding.copy, m.key), updated_by: me }))
      await supabase.from('um_position_access').insert(rowsToCopy)
    }
    setBusy('')
    if (error) return notify('سمت ساخته نشد', 'bad')
    notify(adding.copy ? 'سمت ساخته شد و دسترسی‌ها از سمت انتخاب‌شده کپی شد' : 'سمت ساخته شد؛ دسترسی‌هایش را در ستون خودش تعیین کنید', 'ok')
    setAdding(null)
    await reloadPositions(); await load()
  }

  const showImpact = async () => {
    setBusy('impact')
    const { data, error } = await supabase.rpc('um_position_access_impact')
    setBusy('')
    if (error) return notify('فهرست اثر ساخته نشد', 'bad')
    setImpact((data ?? []) as Impact[])
  }
  const toggleRule = async (on: boolean) => {
    const { error } = await supabase.rpc('um_set_position_access', { p_enforce: on })
    if (error) return notify('انجام نشد؛ دسترسی مدیر سیستم لازم است', 'bad')
    setEnforce(on); setImpact(null); setConfirm(false)
    notify(on ? 'از این پس دسترسی هر کس از سمت او خوانده می‌شود' : 'قاعدهٔ سمت خاموش شد؛ دسترسی‌ها مثل قبل است', 'ok')
  }

  if (enforce === null) return <div className="flex justify-center p-10"><Loader2 className="animate-spin" /></div>
  const losers = (impact ?? []).filter((r) => r.losses.length)
  // people with no position in any project team lose everything but the office: one compact block, not one card each
  const noPos = losers.filter((r) => !r.positions.length)
  const withPos = losers.filter((r) => r.positions.length)
  const gainers = (impact ?? []).filter((r) => r.gains.length)

  return (
    <section className="uc-card overflow-hidden">
      <header className="uc-sec-head">
        <span className="uc-sec-ico"><Table2 size={15} /></span>
        <div className="min-w-0 flex-1">
          <h2>سطح هر سمت در هر ماژول</h2>
          <p>هر سمت در هر ماژول چه سطحی دارد. کسی که در تیم یک پروژه این سمت را دارد، همین دسترسی را می‌گیرد؛ استثناهای هر فرد در پروندهٔ خودش ثبت می‌شود. «دفاتر و صورت‌جلسات» برای همه باز است و «مدیریت کاربران» فقط برای مدیر سامانه.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className={`uc-pa-state${enforce ? ' is-on' : ''}`}><Power size={12} /> {enforce ? 'قاعدهٔ سمت روشن است' : 'قاعدهٔ سمت هنوز خاموش است'}</span>
          <button className="uc-btn uc-btn-sm" onClick={() => void showImpact()} disabled={!!busy}>{busy === 'impact' ? <Loader2 size={13} className="animate-spin" /> : <Eye size={13} />} {enforce ? 'اثر روی افراد' : 'پیش‌نمایش اثر'}</button>
          <button className="uc-btn uc-btn-sm" onClick={() => setAdding({ title: '', side: '', copy: '' })}><Plus size={13} /> سمت تازه</button>
        </div>
      </header>

      {adding && (
        <form className="flex flex-wrap items-center gap-2 px-4 pb-3" onSubmit={(e) => { e.preventDefault(); void addPosition() }}>
          <input autoFocus className="uc-input" style={{ maxWidth: 300 }} value={adding.title} onChange={(e) => setAdding({ ...adding, title: e.target.value })} placeholder="نام سمت، مثلاً «کارشناس HSE کارفرما»" aria-label="نام سمت تازه" />
          <select className="uc-select" style={{ width: 'auto' }} value={adding.side} onChange={(e) => setAdding({ ...adding, side: e.target.value as Side | '' })} aria-label="جایگاه">
            <option value="">جایگاه…</option>{(['employer', 'consultant', 'contractor'] as Side[]).map((s) => <option key={s} value={s}>{SIDE[s].label}</option>)}
          </select>
          <select className="uc-select" style={{ width: 'auto' }} value={adding.copy} onChange={(e) => setAdding({ ...adding, copy: e.target.value })} aria-label="دسترسی‌ها مثل">
            <option value="">دسترسی‌ها از صفر</option>{flat.map((p) => <option key={p.key} value={p.key}>مثل «{p.title}»</option>)}
          </select>
          <button className="uc-btn uc-btn-sm uc-btn-primary" type="submit" disabled={!adding.title.trim() || busy === 'add'}><Check size={13} /> ساختن</button>
          <button className="uc-btn uc-btn-sm uc-btn-ghost" type="button" onClick={() => setAdding(null)}>انصراف</button>
        </form>
      )}

      <div className="uc-pa-legend">
        {LEVELS.map((l) => <span key={l} title={LEVEL[l].does}><i className="uc-pa-cell" data-l={l}>{LEVEL[l].short}</i> {LEVEL[l].label}</span>)}
        <span><i className="uc-pa-cell is-soft" data-l="view">خط‌چین</i> این سطح در آن ماژول معنای معمولش را ندارد؛ روی خانه بزنید تا ببینید چه می‌کند</span>
      </div>

      <div className="uc-pa-wrap">
        <table className="uc-pa-table">
          <thead>
            <tr className="uc-pa-sides">
              <th rowSpan={2} className="uc-pa-corner">ماژول</th>
              {cols.map((g) => <th key={g.side} colSpan={g.items.length} style={{ '--side': sideColor(g.side) } as CSSProperties}>{sideLabel(g.side)}</th>)}
            </tr>
            <tr>
              {cols.flatMap((g) => g.items.map((p, i) => (
                <th key={p.key} className={`uc-pa-pos${i === 0 ? ' is-first' : ''}`} style={{ '--side': sideColor(g.side) } as CSSProperties} title={`${p.title} — ${faNum(openCount(p.key))} ماژول`}>
                  <span>{p.title}</span>
                </th>
              )))}
            </tr>
          </thead>
          <tbody>
            {rows.map((g) => [
              <tr key={`g-${g.title}`} className="uc-pa-group"><th colSpan={flat.length + 1}>{g.title}</th></tr>,
              ...g.items.map((m) => (
                <tr key={m.key}>
                  <th className="uc-pa-mod">{m.label}{RULE_MODULES.includes(m.key) && <ModuleRule module={m.key} labels={labels} base={enforce} />}{BY_OWN.has(m.key) && <span className="uc-rule is-later" title="این ماژول پروژه‌محور نیست و کلید ندارد: هر کس روی کار خودش کار می‌کند. معنی هر سطح را با زدن خانهٔ جدول ببینید">بر پایهٔ کار خود شخص</span>}</th>
                  {cols.flatMap((col) => col.items.map((p, i) => {
                    const raw = level(p.key, m.key)
                    const inner = innerRole(m.key)
                    const mine = inner && roles[p.key]?.[inner]
                    const set = moduleLevels(m.key, !!ruled[m.key], mine ? roleFa(mine) : null)
                    const l = set.shown(raw), note = set.note, now = set.does(l)
                    return (
                      <td key={p.key} className={i === 0 ? 'is-first' : ''}>
                        <Popover label={`${p.title} در ${m.label}`} align="start" trigger={({ toggle }) => (
                          <button className={`uc-pa-cell${now.plain ? '' : ' is-soft'}`} data-l={l} onClick={toggle} disabled={busy === `${p.key}|${m.key}`} title={`${p.title} · ${m.label}: ${LEVEL[l].label} — ${now.does}`} aria-label={`${p.title} در ${m.label}: ${LEVEL[l].label}`}>
                            {LEVEL[l].short}
                          </button>
                        )}>
                          {(close) => (
                            <div className="uc-pa-menu">
                              <p className="uc-eyebrow px-2.5 pb-1 pt-1.5">{p.title} · {m.label}</p>
                              {note && <p className="uc-pa-note">{note}</p>}
                              {set.levels.map((x) => (
                                <button key={x} className="uc-pop-item" onClick={() => { close(); if (x !== l) void setLevel(p, m, x) }}>
                                  <i className="uc-pa-cell" data-l={x}>{LEVEL[x].short}</i>
                                  <span className="min-w-0 flex-1"><b className="text-[12.5px]">{LEVEL[x].label}</b><small className="block" style={{ color: 'var(--uc-muted)' }}>{set.does(x).does}</small></span>
                                  {x === l && <Check size={13} />}
                                </button>
                              ))}
                            </div>
                          )}
                        </Popover>
                      </td>
                    )
                  }))}
                </tr>
              )),
            ])}
          </tbody>
        </table>
      </div>

      {impact && (
        <Drawer title={enforce ? 'اثر قاعدهٔ سمت روی افراد' : 'اگر قاعدهٔ سمت روشن شود'} subtitle={`${faNum(losers.length)} نفر ماژولی را از دست می‌دهند · ${faNum(gainers.length)} نفر ماژول تازه می‌گیرند`} onClose={() => setImpact(null)}
          footer={enforce
            ? <button className="uc-btn uc-btn-danger" onClick={() => void toggleRule(false)}><Power size={14} /> خاموش کردن قاعده</button>
            : <button className="uc-btn uc-btn-primary" onClick={() => setConfirm(true)}><Power size={14} /> روشن کردن قاعده</button>}>
          <p className="text-[12.5px] leading-7" style={{ color: 'var(--uc-ink-2)' }}>
            {enforce ? 'مقایسه با زمانی که دسترسی‌ها دستی و تک‌به‌تک بود.' : 'هیچ چیز هنوز تغییر نکرده است.'} کسی که ماژولی را از دست می‌دهد یا باید سمت درستش در تیم پروژه ثبت شود، یا آن ماژول در پرونده‌اش به‌عنوان استثنا باز شود.
          </p>
          {noPos.length > 0 && (
            <div className="uc-pa-person mt-3" style={{ borderColor: 'color-mix(in srgb, var(--uc-bad) 35%, var(--uc-line))' }}>
              <p className="m-0"><TrendingDown size={13} style={{ color: 'var(--uc-bad)', verticalAlign: -2 }} /> <b>{faNum(noPos.length)} نفر هیچ سمتی در تیم پروژه‌ها ندارند</b> و جز «دفاتر و صورت‌جلسات» و ماژول‌هایی که دستی برایشان باز شده، چیزی برایشان باز نمی‌ماند. پیش از روشن کردن، سمتشان را در پروندهٔ هر نفر (زبانهٔ پروژه‌ها) تعیین کنید.</p>
              <p className="m-0 mt-2 flex flex-wrap gap-1">{noPos.map((r) => <span key={r.user_id} className="uc-pa-tag is-loss">{r.full_name}</span>)}</p>
            </div>
          )}
          <ul className="mt-3 flex flex-col gap-2">
            {[...withPos, ...gainers.filter((g) => !g.losses.length)].map((r) => (
              <li key={r.user_id} className="uc-pa-person">
                <p className="m-0"><b>{r.full_name}</b> <small style={{ color: 'var(--uc-muted)' }}>{r.positions.length ? r.positions.join('، ') : 'بدون سمت در تیم پروژه‌ها'}</small></p>
                {r.losses.length > 0 && <p className="m-0 mt-1 flex flex-wrap items-center gap-1"><TrendingDown size={13} style={{ color: 'var(--uc-bad)' }} />{r.losses.map((x) => <span key={x} className="uc-pa-tag is-loss">{x}</span>)}</p>}
                {r.gains.length > 0 && <p className="m-0 mt-1 flex flex-wrap items-center gap-1"><TrendingUp size={13} style={{ color: 'var(--uc-ok)' }} />{r.gains.map((x) => <span key={x} className="uc-pa-tag is-gain">{x}</span>)}</p>}
              </li>
            ))}
            {!losers.length && !gainers.length && <li className="uc-eyebrow">برای هیچ‌کس تغییری نیست.</li>}
            {!withPos.length && noPos.length > 0 && !gainers.length && <li className="uc-eyebrow">کسی که سمت دارد چیزی از دست نمی‌دهد.</li>}
          </ul>
        </Drawer>
      )}
      {confirm && (
        <ConfirmDialog tone="primary" title="روشن کردن قاعدهٔ سمت" confirmLabel="روشن کن"
          description={`از این پس ماژول‌ها و کارهای هر کس از سمت او در تیم پروژه‌ها خوانده می‌شود. ${faNum(losers.length)} نفر ماژول‌هایی را از دست می‌دهند و ${faNum(gainers.length)} نفر ماژول تازه می‌گیرند. استثناهای دستی هر فرد سر جایش می‌ماند و هر وقت لازم شد می‌توانید قاعده را خاموش کنید.`}
          onClose={() => setConfirm(false)} onConfirm={() => toggleRule(true)} />
      )}
    </section>
  )
}
