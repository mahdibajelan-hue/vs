import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Lock, RotateCcw, Save, Table2 } from 'lucide-react'
import { useAuthStore } from '../../../store/useAuthStore'
import { Card, CardTitle } from '../components/ui'
import { BG, BORDER, INK, INK_SOFT, MUTED_FG, SAFETY_INK, SURFACE_2, toFa } from '../lib/theme'
import { AXES, changedCount, currentOverrides, getAt, GUIDE_ROOTS, isSkipped, ROOT_FA, SEED, TABLE_FA, type RootKey } from '../mega/guideTables'
import { loadGuideOverrides, saveGuideGroup, useGuideVersion } from '../mega/guideTablesDb'

type Draft = Record<string, number | null>
const KEY_FA: Record<string, string> = {
  year: 'سال شمسی', gregorian: 'سال میلادی', min: 'از', max: 'تا', value: 'مقدار', rate: 'نرخ روزانهٔ دکل (دلار)', share: 'سهم دکل', days: 'روز حفاری', daysRange: 'بازهٔ روز',
  split: 'سهم اجزا (٪)', material: 'مصالح', services: 'خدمات', rig: 'دکل', logistics: 'پشتیبانی', em: 'مهندسی و مدیریت', pct: 'درصد', n: 'تعداد در کار', standby: 'یدک',
  goods: 'کالا', works: 'اجرا', mgmt: 'مدیریت', small: 'تا ۲۰ اینچ', large: 'بالای ۲۰ اینچ', usdPerKg: 'دلار بر کیلوگرم', mmscfd: 'MMSCFD', kbpd: 'هزار بشکه در روز',
  headBar: 'هد (بار)', hp: 'اسب بخار', tefc: 'TEFC', teaac: 'TEAAC', usd: 'دلار', bpd: 'بشکه در روز', psi: 'psi', gor: 'GOR', head: 'هد', rotary: 'دوار', fixed: 'ثابت', piping: 'پایپینگ',
  electrical: 'برق', instrument: 'ابزار دقیق', fireSafety: 'ایمنی', construction: 'اجرا', main: 'اصلی', otherMech: 'سایر مکانیکی',
}
const fa = (k: string) => KEY_FA[k] ?? k
const isNum = (x: unknown) => typeof x === 'number' || x === null
const numArr = (x: unknown): x is (number | null)[] => Array.isArray(x) && x.length > 0 && x.every(isNum)
const hasNum = (x: unknown): boolean => isNum(x) || (Array.isArray(x) ? x.some(hasNum) : !!x && typeof x === 'object' && Object.entries(x).some(([k, v]) => !isSkipped(k) && hasNum(v)))

/**
 * The guide's tables, editable by an admin: change a number when a new edition comes out or a value needs correcting,
 * then save; the estimate, the details and the calculators use it at once. Changed cells are marked with the guide's
 * own value; «بازگشت به راهنما» drops the group's changes.
 */
export function GuideTablesPanel() {
  const isAdmin = !!useAuthStore((s) => s.profile?.isAdmin)
  const v = useGuideVersion()
  const [root, setRoot] = useState<RootKey>('CH1')
  const [draft, setDraft] = useState<Draft>({})
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => { void loadGuideOverrides() }, [])
  useEffect(() => { setDraft({ ...(currentOverrides()[root] ?? {}) }); setMsg(null) }, [root, v])

  const seed = SEED[root]
  const dirty = useMemo(() => JSON.stringify(draft) !== JSON.stringify(currentOverrides()[root] ?? {}), [draft, root, v])
  const valueAt = (p: string) => (p in draft ? draft[p] : (getAt(seed, p) as number | null))
  const set = (p: string, raw: string) => {
    const s = getAt(seed, p) as number | null
    const x = raw.trim() === '' ? null : Number(raw.replace(/[٬,]/g, '').replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))))
    if (x !== null && !Number.isFinite(x)) return
    setDraft((d) => { const n = { ...d }; if (x === s) delete n[p]; else n[p] = x; return n })
  }
  const save = async (changes: Draft) => {
    setBusy(true); setMsg(null)
    const err = await saveGuideGroup(root, changes)
    setBusy(false); setMsg(err ? `ذخیره نشد: ${err}` : 'ذخیره شد؛ برآوردها با عددهای تازه حساب می‌شوند.')
  }

  const cell = (p: string) => {
    const s = getAt(seed, p) as number | null
    const val = valueAt(p)
    const changed = p in draft
    if (s === Infinity) return <span className="gt-cell is-ro">∞</span>
    return (
      <input key={p} className={`gt-cell${changed ? ' is-changed' : ''}`} dir="ltr" inputMode="decimal" disabled={!isAdmin} aria-label={p}
        title={changed ? `عدد راهنما: ${s ?? 'خالی'}` : undefined} defaultValue={val == null ? '' : String(val)} onBlur={(e) => set(p, e.target.value)} />
    )
  }

  /** a value of the group rendered by its shape */
  const render = (x: unknown, p: string, depth: number): ReactNode => {
    if (isNum(x)) return cell(p)
    const ax = AXES[`${root}.${p}`]
    if (numArr(x)) {
      return (
        <div className="gt-scroll"><table className="gt-table"><tbody>
          {ax?.cols && <tr>{ax.cols.map((c) => <th key={c}>{c}</th>)}</tr>}
          <tr>{x.map((_, i) => <td key={i}>{cell(`${p}.${i}`)}</td>)}</tr>
        </tbody></table></div>
      )
    }
    if (Array.isArray(x) && x.every((r) => numArr(r))) return <Grid rows={ax?.rows} cols={ax?.cols} m={x as (number | null)[][]} p={p} cell={cell} />
    if (Array.isArray(x) && x.every((m) => Array.isArray(m) && m.every((r) => numArr(r)))) {
      return <div className="flex flex-col gap-2">{(x as (number | null)[][][]).map((m, i) => <div key={i}><p className="gt-sub">{ax?.outer?.[i] ?? toFa(i + 1)}</p><Grid rows={ax?.rows} cols={ax?.cols} m={m} p={`${p}.${i}`} cell={cell} /></div>)}</div>
    }
    if (Array.isArray(x) && x.every((o) => o && typeof o === 'object' && !Array.isArray(o))) {
      const cols = [...new Set(x.flatMap((o) => Object.keys(o as object)))].filter((k) => !isSkipped(k))
      return (
        <div className="gt-scroll"><table className="gt-table"><tbody>
          <tr>{cols.map((c) => <th key={c}>{fa(c)}</th>)}</tr>
          {x.map((o, i) => <tr key={i}>{cols.map((c) => { const y = (o as Record<string, unknown>)[c]; return <td key={c}>{isNum(y) ? cell(`${p}.${i}.${c}`) : <span className="gt-text">{typeof y === 'string' ? y : ''}</span>}</td> })}</tr>)}
        </tbody></table></div>
      )
    }
    if (Array.isArray(x)) return <div className="flex flex-col gap-1">{x.map((y, i) => hasNum(y) ? <div key={i} className="gt-row"><span className="gt-k">{Array.isArray(y) && typeof y[0] === 'string' ? y[0] : toFa(i + 1)}</span>{render(y, `${p}.${i}`, depth + 1)}</div> : null)}</div>
    if (x && typeof x === 'object') {
      const entries = Object.entries(x).filter(([k, y]) => !isSkipped(k) && hasNum(y))
      return (
        <div className={depth ? 'gt-obj' : 'gt-obj is-top'}>
          {entries.map(([k, y]) => isNum(y)
            ? <label key={k} className="gt-row"><span className="gt-k">{fa(k)}</span>{cell(p ? `${p}.${k}` : k)}</label>
            : <div key={k} className="gt-block"><p className="gt-sub">{y && typeof (y as { label?: unknown }).label === 'string' ? (y as { label: string }).label : fa(k)}</p>{render(y, p ? `${p}.${k}` : k, depth + 1)}</div>)}
        </div>
      )
    }
    return null
  }

  const tables = Object.entries(GUIDE_ROOTS[root]).filter(([k, x]) => !isSkipped(k) && hasNum(x))
  const roots = Object.keys(GUIDE_ROOTS) as RootKey[]
  const n = Object.keys(draft).length

  return (
    <div className="h-full overflow-y-auto est-scroll">
      <div className="mx-auto grid max-w-6xl gap-4 px-4 py-4 pb-24 lg:grid-cols-[230px_minmax(0,1fr)] lg:pb-8">
        <aside className="flex flex-col gap-1 lg:sticky lg:top-3 lg:self-start">
          <p className="mb-1 text-xs leading-relaxed" style={{ color: MUTED_FG }}>جدول‌های راهنمای برآورد شرکت ملی نفت که برآورد واحدها از آن‌ها حساب می‌شود. {isAdmin ? 'با تغییر هر عدد و ذخیره، همهٔ برآوردها با عدد تازه حساب می‌شوند.' : 'فقط مدیر سامانه می‌تواند عددها را تغییر دهد.'}</p>
          {roots.map((k) => {
            const c = changedCount(currentOverrides(), k)
            return <button key={k} type="button" className={`gt-nav${k === root ? ' is-on' : ''}`} onClick={() => setRoot(k)}>{ROOT_FA[k]}{c > 0 && <span className="gt-badge">{toFa(c)} تغییر</span>}</button>
          })}
        </aside>
        <div className="flex min-w-0 flex-col gap-4">
          <Card>
            <CardTitle icon={<Table2 size={16} />} title={ROOT_FA[root]}
              hint={isAdmin ? 'روی هر عدد بزنید و مقدار تازه را بنویسید. خانه‌های تغییرکرده رنگی‌اند و عدد اصلی راهنما در راهنمای خانه آمده است.' : <span className="inline-flex items-center gap-1"><Lock size={12} /> فقط خواندنی</span>}
              right={isAdmin ? (
                <div className="flex flex-wrap gap-2">
                  {changedCount(currentOverrides(), root) > 0 && <button type="button" className="est-btn is-quiet" disabled={busy} onClick={() => { if (confirm('همهٔ تغییرهای این بخش حذف و عددهای راهنما برگردانده شود؟')) void save({}) }}><RotateCcw size={13} /> بازگشت به راهنما</button>}
                  <button type="button" className="est-btn is-primary" disabled={busy || !dirty} onClick={() => void save(draft)}><Save size={13} /> ذخیره{n ? ` (${toFa(n)})` : ''}</button>
                </div>
              ) : undefined} />
            {msg && <p className="mb-2 text-xs" style={{ color: msg.startsWith('ذخیره نشد') ? 'var(--est-danger-ink)' : SAFETY_INK }}>{msg}</p>}
          </Card>
          {tables.map(([k, x]) => (
            <Card key={`${root}-${k}-${v}`}>
              <CardTitle title={TABLE_FA[`${root}.${k}`] ?? fa(k)} />
              {render(x, k, 1)}
            </Card>
          ))}
        </div>
      </div>
      <style>{`
        .gt-nav { text-align: right; padding: .45rem .7rem; border-radius: 9px; font-size: 12.5px; color: ${INK_SOFT}; border: 1px solid transparent; display: flex; justify-content: space-between; gap: .4rem; align-items: center; }
        .gt-nav:hover { background: ${SURFACE_2}; color: ${INK}; }
        .gt-nav.is-on { background: ${SURFACE_2}; border-color: ${BORDER}; color: ${INK}; font-weight: 700; box-shadow: inset -3px 0 0 ${SAFETY_INK}; }
        .gt-badge { font-size: 10.5px; padding: 0 .4rem; border-radius: 99px; background: color-mix(in srgb, ${SAFETY_INK} 18%, transparent); color: ${SAFETY_INK}; white-space: nowrap; }
        .gt-scroll { overflow-x: auto; }
        .gt-table { border-collapse: separate; border-spacing: 3px; font-size: 12px; }
        .gt-table th { font-weight: 600; color: ${MUTED_FG}; white-space: nowrap; padding: 0 .3rem; text-align: center; font-size: 11px; }
        .gt-cell { width: 7.2rem; padding: .3rem .4rem; border-radius: 7px; border: 1px solid ${BORDER}; background: ${BG}; color: ${INK}; font-size: 12.5px; font-variant-numeric: tabular-nums; text-align: left; }
        .gt-cell:focus-visible { outline: 2px solid ${SAFETY_INK}; outline-offset: 1px; }
        .gt-cell:disabled { opacity: .9; }
        .gt-cell.is-changed { border-color: ${SAFETY_INK}; background: color-mix(in srgb, ${SAFETY_INK} 12%, ${BG}); }
        .gt-cell.is-ro { display: inline-block; text-align: center; color: ${MUTED_FG}; }
        .gt-obj { display: flex; flex-direction: column; gap: .35rem; }
        .gt-row { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem; }
        .gt-k { min-width: 9rem; font-size: 12px; color: ${INK_SOFT}; }
        .gt-sub { margin: .3rem 0 .2rem; font-size: 12px; font-weight: 700; color: ${INK}; }
        .gt-text { font-size: 12px; color: ${INK_SOFT}; white-space: nowrap; }
        .gt-block { padding-top: .2rem; }
      `}</style>
    </div>
  )
}

function Grid({ rows, cols, m, p, cell }: { rows?: string[]; cols?: string[]; m: (number | null)[][]; p: string; cell: (p: string) => ReactNode }) {
  return (
    <div className="gt-scroll"><table className="gt-table"><tbody>
      {cols && <tr><th />{cols.map((c) => <th key={c}>{c}</th>)}</tr>}
      {m.map((r, i) => <tr key={i}><th>{rows?.[i] ?? toFa(i + 1)}</th>{r.map((_, j) => <td key={j}>{cell(`${p}.${i}.${j}`)}</td>)}</tr>)}
    </tbody></table></div>
  )
}
