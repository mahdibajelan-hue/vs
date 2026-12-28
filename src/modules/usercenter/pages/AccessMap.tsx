import { useCallback, useEffect, useMemo, useState } from 'react'
import { CircleAlert, CircleCheck, Download, ExternalLink, Eye, RefreshCw, Search } from 'lucide-react'
import { viewAsHref } from '../../../lib/viewAs'
import { supabase } from '../../../lib/supabaseClient'
import { useMasterDataStore } from '../../masterdata/store/useMasterDataStore'
import { Avatar, Drawer, EmptyState } from '../components/ui'
import { displayName, faNum } from '../lib/format'
import { usePeople, type PersonRow } from '../lib/people'
import { lastCheck, readAll, useTruth, type LastCheck } from '../lib/truth'
import { cellOf, gapText, REAL_FA, REALS, realText, type Real, type Truth } from '../lib/truthText'
import { useUserCenterStore } from '../store/useUserCenterStore'
import type { UcUser } from '../types'

interface Mod { key: string; label: string }
const GAP_FA = { more: 'بیش از جدول سمت‌ها', less: 'کمتر از جدول سمت‌ها' } as const
const when = (iso: string) => new Date(iso).toLocaleString('fa-IR-u-ca-persian', { month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Tehran' })

/**
 * «نقشهٔ دسترسی»: people × modules, each cell answered by the rules the modules themselves decide with (um_access_truth).
 * A coloured edge marks a cell where that differs from the table of positions; the timer compares the whole map with the
 * database itself every night.
 */
export function AccessMap({ onOpen }: { onOpen: (id: string) => void }) {
  const users = useUserCenterStore((s) => s.users)
  const by = useTruth((s) => s.by)
  const error = useTruth((s) => s.error)
  const people = usePeople()
  const projects = useMasterDataStore((s) => s.projects)
  const [mods, setMods] = useState<Mod[]>([])
  const [check, setCheck] = useState<LastCheck | null>(null)
  const [reading, setReading] = useState(true)
  const [round, setRound] = useState(0)
  const [q, setQ] = useState('')
  const [project, setProject] = useState('')
  const [only, setOnly] = useState<'' | 'more' | 'less'>('')
  const [cell, setCell] = useState<{ user: UcUser; mod: Mod } | null>(null)

  const active = useMemo(() => users.filter((u) => u.accountStatus === 'active' && !u.deletedAt).sort((a, b) => Number(a.isAdmin) - Number(b.isAdmin) || displayName(a).localeCompare(displayName(b), 'fa')), [users])
  const ids = active.map((u) => u.id).join(',')
  useEffect(() => {
    void supabase.from('rasta_modules').select('key, label_fa').eq('is_active', true).neq('key', 'admin').then(({ data }) => setMods(((data ?? []) as { key: string; label_fa: string }[]).map((m) => ({ key: m.key, label: m.label_fa })).sort((a, b) => a.label.localeCompare(b.label, 'fa'))))
    void lastCheck().then(setCheck)
    void useMasterDataStore.getState().fetchAll()
  }, [])
  useEffect(() => { if (!ids) return; setReading(true); return readAll(ids.split(','), () => setReading(false)) }, [ids, round])

  const row = useMemo(() => new Map(people.rows.filter((r) => r.userId).map((r) => [r.userId!, r] as [string, PersonRow])), [people.rows])
  const posOf = useCallback((id: string) => (row.get(id)?.positions ?? []).map((p) => `${p.title} · ${p.project}`), [row])
  const find = (t: Truth | undefined, key: string) => t?.modules.find((m) => m.key === key)
  const at = (u: UcUser, key: string) => (u.isAdmin ? { real: 'manage' as Real, table: 'manage' as Real, ok: true, gap: null } : cellOf(find(by[u.id], key), project))
  const count = (g: 'more' | 'less') => active.reduce((n, u) => n + (by[u.id] ? mods.filter((m) => at(u, m.key).gap === g).length : 0), 0)
  const text = q.trim()
  const shown = active.filter((u) => (!text || [displayName(u), u.positionTitle, ...posOf(u.id)].some((v) => v.includes(text))) && (!only || mods.some((m) => at(u, m.key).gap === only)) && (!project || u.isAdmin || !!by[u.id]?.modules.some((m) => m.items.some((i) => i.project === project))))
  const read = active.filter((u) => by[u.id]).length

  function csv() {
    const head = ['نام', 'سمت‌ها', ...mods.map((m) => m.label)]
    const lines = shown.map((u) => [displayName(u), posOf(u.id).join('، '), ...mods.map((m) => { if (u.isAdmin) return REAL_FA.manage; const t = find(by[u.id], m.key); return [realText(t), ...gapText(t)].join(' — ') })])
    const body = '\uFEFF' + [head, ...lines].map((l) => l.map((v) => `"${String(v).replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"`).join(',')).join('\n')
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([body], { type: 'text/csv;charset=utf-8' })); a.download = 'access-map.csv'; document.body.appendChild(a); a.click(); a.remove()
  }
  const t = cell ? find(by[cell.user.id], cell.mod.key) : undefined

  return (
    <section className="uc-card uc-map">
      <header className="uc-sec-head flex-wrap">
        <div className="min-w-0 flex-1" style={{ minWidth: 260 }}>
          <h2>هر کس در عمل چه می‌بیند و چه می‌کند</h2>
          <p>هر خانه از قاعدهٔ خود همان ماژول پرسیده می‌شود، نه از جدول سمت‌ها. خانهٔ علامت‌دار با جدول فرق دارد؛ روی آن بزنید.</p>
        </div>
        {check && (check.diffs === 0
          ? <span className="uc-badge is-ok"><CircleCheck size={12} aria-hidden /> با پایگاه داده یکی است · {when(check.at)}</span>
          : <span className="uc-badge is-bad"><CircleAlert size={12} aria-hidden /> {faNum(check.diffs)} فرق با پایگاه داده · {when(check.at)}</span>)}
      </header>
      <div className="uc-map-bar">
        <span className="relative">
          <Search size={14} className="pointer-events-none absolute top-1/2 -translate-y-1/2" style={{ insetInlineStart: 11, color: 'var(--uc-muted)' }} aria-hidden />
          <input className="uc-input" style={{ paddingInlineStart: 32, width: 220 }} placeholder="نام یا سمت…" aria-label="جستجوی نام یا سمت" value={q} onChange={(e) => setQ(e.target.value)} />
        </span>
        <select className="uc-select" style={{ width: 'auto', maxWidth: 280 }} aria-label="پروژه" value={project} onChange={(e) => setProject(e.target.value)}>
          <option value="">همهٔ پروژه‌ها (بالاترین سطح)</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.officialName}</option>)}
        </select>
        <div className="uc-seg" role="group" aria-label="تفاوت با جدول">
          <button aria-pressed={!only} onClick={() => setOnly('')}>همه</button>
          <button aria-pressed={only === 'more'} onClick={() => setOnly('more')}>بیش از جدول ({faNum(count('more'))})</button>
          <button aria-pressed={only === 'less'} onClick={() => setOnly('less')}>کمتر از جدول ({faNum(count('less'))})</button>
        </div>
        <span className="flex-1" />
        {reading ? <span className="uc-eyebrow" role="status">خوانده شد: {faNum(read)} از {faNum(active.length)} نفر</span> : <button className="uc-btn uc-btn-sm" onClick={() => setRound(round + 1)}><RefreshCw size={13} aria-hidden /> خواندن دوباره</button>}
        <button className="uc-btn uc-btn-sm" disabled={reading || !shown.length} onClick={csv}><Download size={13} aria-hidden /> خروجی اکسل</button>
      </div>
      {error && <p className="uc-note is-bad" role="alert">{error}</p>}
      {!shown.length ? <EmptyState icon={<Search size={20} />} title="کسی با این شرط نیست" text={reading ? 'هنوز در حال خواندن است.' : 'جستجو یا پروژه را عوض کنید.'} /> : (
        <div className="uc-map-wrap">
          <table className="uc-map-table">
            <thead><tr><th scope="col">شخص</th>{mods.map((m) => <th key={m.key} scope="col"><span>{m.label}</span></th>)}</tr></thead>
            <tbody>
              {shown.map((u) => (
                <tr key={u.id}>
                  <th scope="row"><button className="uc-map-person" onClick={() => onOpen(u.id)} title={posOf(u.id).join('\n')}>
                    <Avatar user={u} size={30} /><span className="min-w-0"><b>{displayName(u)}</b><small>{u.isAdmin ? 'مدیر سیستم' : posOf(u.id)[0] ?? 'بدون سمت'}{posOf(u.id).length > 1 ? ` و ${faNum(posOf(u.id).length - 1)} سمت دیگر` : ''}</small></span>
                  </button></th>
                  {mods.map((m) => {
                    if (!u.isAdmin && !by[u.id]) return <td key={m.key}><i className="uc-map-wait" /></td>
                    const c = at(u, m.key)
                    const label = `${displayName(u)}، ${m.label}: ${REAL_FA[c.real]}${c.gap ? `، ${GAP_FA[c.gap]}` : ''}`
                    return <td key={m.key}><button className="uc-real" data-l={c.real} data-gap={c.gap ?? undefined} aria-label={label} title={c.gap ? `${GAP_FA[c.gap]}: جدول «${REAL_FA[c.table]}»` : undefined} disabled={u.isAdmin} onClick={() => setCell({ user: u, mod: m })}>{c.real === 'none' ? '—' : REAL_FA[c.real]}</button></td>
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="uc-map-legend">{REALS.map((l) => <span key={l} className="uc-real" data-l={l}>{REAL_FA[l]}</span>)}<span><i className="uc-real" data-l="view" data-gap="more">&nbsp;</i> بیش از جدول</span><span><i className="uc-real" data-l="view" data-gap="less">&nbsp;</i> کمتر از جدول</span></p>

      {cell && (
        <Drawer title={cell.mod.label} subtitle={displayName(cell.user)} onClose={() => setCell(null)} footer={<><a className="uc-btn" href={viewAsHref(cell.user.id)} target="_blank" rel="noopener noreferrer"><Eye size={14} aria-hidden /> دیدن از چشم او</a><button className="uc-btn uc-btn-primary" onClick={() => onOpen(cell.user.id)}><ExternalLink size={14} aria-hidden /> پروندهٔ او</button></>}>
          <p className="text-[13.5px] leading-8"><b>در عمل:</b> {realText(t)}</p>
          {gapText(t).map((g) => <p key={g} className="uc-gap">{g}</p>)}
          {t && t.items.some((i) => i.project) && (
            <table className="uc-map-items"><thead><tr><th>پروژه</th><th>در عمل</th><th>جدول سمت‌ها</th></tr></thead>
              <tbody>{t.items.map((i) => <tr key={i.project} className={i.ok ? '' : 'is-gap'}><td>{i.name ?? 'پروژهٔ بی‌نام'}</td><td><span className="uc-real" data-l={i.real}>{REAL_FA[i.real]}</span></td><td>{REAL_FA[i.table]}</td></tr>)}</tbody></table>
          )}
          {!t && <p className="uc-eyebrow">نه جدول سمت‌ها این ماژول را می‌دهد و نه خود ماژول.</p>}
        </Drawer>
      )}
    </section>
  )
}
