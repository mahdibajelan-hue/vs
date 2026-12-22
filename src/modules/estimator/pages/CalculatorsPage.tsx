import { useMemo, useState } from 'react'
import { AlertTriangle, BookOpen, FunctionSquare, RotateCcw } from 'lucide-react'
import { Card, CardTitle, Field } from '../components/ui'
import { BG, BORDER, INK, INK_SOFT, MUTED_FG, SAFETY_INK, SURFACE_2 } from '../lib/theme'
import { CALC_GROUP_FA, CALCS, type Calc } from '../mega/calculators'

const faNum = (v: number, d = 1) => (Number.isFinite(v) ? v.toLocaleString('fa-IR', { maximumFractionDigits: d }) : '—')
const defaults = (c: Calc) => Object.fromEntries(c.inputs.map((i) => [i.key, i.def])) as Record<string, number>

/**
 * Engineering calculators from the estimating guide: pick one on the right, change its inputs, and read the result
 * with the formula, the step-by-step numbers, the source and a short guide on choosing the inputs.
 */
export function CalculatorsPage() {
  const [key, setKey] = useState(CALCS[0].key)
  const [vals, setVals] = useState<Record<string, Record<string, number>>>({})
  const calc = CALCS.find((c) => c.key === key) ?? CALCS[0]
  const v = vals[calc.key] ?? defaults(calc)
  const run = useMemo(() => { try { return calc.run(v) } catch { return null } }, [calc, v])
  const set = (k: string, x: number) => setVals((o) => ({ ...o, [calc.key]: { ...v, [k]: x } }))
  const groups = [...new Set(CALCS.map((c) => c.group))]

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto grid max-w-[1200px] gap-4 p-4 lg:grid-cols-[250px_minmax(0,1fr)] lg:p-6">
        <aside className="flex flex-col gap-3 lg:sticky lg:top-3 lg:self-start">
          <div>
            <h1 className="text-lg font-black" style={{ color: INK }}>محاسبات مهندسی</h1>
            <p className="mt-1 text-xs leading-relaxed" style={{ color: MUTED_FG }}>فرمول‌های راهنمای برآورد و روابط لازم برای ورودی‌های آن، با راهنمای انتخاب اعداد.</p>
          </div>
          <nav className="calc-nav" aria-label="ماشین‌حساب‌ها">
            {groups.map((g) => (
              <div key={g}>
                <p className="calc-cap">{CALC_GROUP_FA[g]}</p>
                {CALCS.filter((c) => c.group === g).map((c) => (
                  <button key={c.key} type="button" className={`calc-item${c.key === calc.key ? ' is-on' : ''}`} onClick={() => setKey(c.key)} aria-current={c.key === calc.key}>{c.title}</button>
                ))}
              </div>
            ))}
          </nav>
        </aside>

        <div className="flex min-w-0 flex-col gap-4">
          <Card>
            <CardTitle icon={<FunctionSquare size={16} />} title={calc.title} hint={calc.source}
              right={vals[calc.key] ? <button type="button" className="est-btn is-quiet" onClick={() => setVals((o) => { const n = { ...o }; delete n[calc.key]; return n })}><RotateCcw size={13} /> مقادیر پیش‌فرض</button> : undefined} />
            <div className="calc-formula" dir="ltr">{calc.formula.map((x) => <div key={x}>{x}</div>)}</div>
            <div className="mt-4 grid gap-x-4 sm:grid-cols-2 xl:grid-cols-3">
              {calc.inputs.map((i) => i.options ? (
                <label key={i.key} className="mb-3 block">
                  <span className="mb-1 block text-xs font-medium" style={{ color: INK_SOFT }}>{i.label}</span>
                  <select className="est-input w-full rounded-lg px-2.5 py-2 text-sm" style={{ background: SURFACE_2, border: `1px solid ${BORDER}`, color: INK }} value={v[i.key]} onChange={(e) => set(i.key, Number(e.target.value))}>
                    {i.options.map(([o, l]) => <option key={o} value={o}>{l}</option>)}
                  </select>
                </label>
              ) : (
                <Field key={i.key} label={i.label} unit={i.unit} value={v[i.key]} step={i.step ?? 1} min={i.min ?? 0} hint={i.hint} onChange={(x) => set(i.key, x)} />
              ))}
            </div>
          </Card>

          <Card>
            <CardTitle title="نتیجه" />
            {run ? (
              <>
                <div className="calc-out">
                  {run.out.map((o, i) => (
                    <div key={i} className={o.strong ? 'is-strong' : ''}>
                      <span>{o.label}</span>
                      <b className="est-mono">{faNum(o.value, o.digits ?? 1)}</b>
                      {o.unit && <small>{o.unit}</small>}
                    </div>
                  ))}
                </div>
                {run.steps.length > 0 && <ul className="calc-steps">{run.steps.map((s) => <li key={s}>{s}</li>)}</ul>}
                {run.warn?.map((w) => <p key={w} className="calc-warn"><AlertTriangle size={14} /> {w}</p>)}
              </>
            ) : <p className="text-sm" style={{ color: MUTED_FG }}>ورودی‌ها را بررسی کنید.</p>}
          </Card>

          <Card>
            <CardTitle icon={<BookOpen size={16} />} title="راهنمای استفاده" />
            <div className="flex flex-col gap-2 text-[13px] leading-loose" style={{ color: INK_SOFT }}>{calc.guide.map((g) => <p key={g}>{g}</p>)}</div>
          </Card>
        </div>
      </div>
      <style>{`
        .calc-nav { display: flex; flex-direction: column; gap: .6rem; }
        .calc-cap { margin: 0 0 .25rem; font-size: 11px; font-weight: 700; color: ${MUTED_FG}; }
        .calc-item { display: block; width: 100%; text-align: right; padding: .45rem .7rem; border-radius: 9px; font-size: 13px; color: ${INK_SOFT}; border: 1px solid transparent; transition: background-color 150ms ease, color 150ms ease; }
        .calc-item:hover { background: ${SURFACE_2}; color: ${INK}; }
        .calc-item.is-on { background: ${SURFACE_2}; border-color: ${BORDER}; color: ${INK}; font-weight: 700; box-shadow: inset -3px 0 0 ${SAFETY_INK}; }
        .calc-item:focus-visible { outline: 2px solid ${SAFETY_INK}; outline-offset: 1px; }
        .calc-formula { padding: .7rem .9rem; border-radius: 10px; background: ${BG}; border: 1px solid ${BORDER}; font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 13px; line-height: 2; color: ${INK}; overflow-x: auto; }
        .calc-out { display: grid; grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); gap: .6rem; }
        .calc-out > div { padding: .65rem .8rem; border-radius: 10px; background: ${SURFACE_2}; border: 1px solid ${BORDER}; display: flex; flex-wrap: wrap; align-items: baseline; gap: .1rem .4rem; }
        .calc-out > div > span { width: 100%; font-size: 11.5px; color: ${MUTED_FG}; }
        .calc-out > div > b { font-size: 18px; color: ${INK}; }
        .calc-out > div > small { font-size: 11.5px; color: ${MUTED_FG}; }
        .calc-out > div.is-strong { border-color: color-mix(in srgb, ${SAFETY_INK} 45%, ${BORDER}); }
        .calc-out > div.is-strong > b { color: ${SAFETY_INK}; }
        .calc-steps { margin: .8rem 0 0; padding-inline-start: 1.1rem; font-size: 12.5px; line-height: 2; color: ${INK_SOFT}; list-style: disc; }
        .calc-warn { margin-top: .6rem; display: flex; gap: .4rem; align-items: flex-start; font-size: 12.5px; color: var(--est-warn-ink, ${SAFETY_INK}); }
      `}</style>
    </div>
  )
}
