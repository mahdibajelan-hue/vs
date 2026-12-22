import { TrendingUp } from 'lucide-react'
import type { EstFullInputs, EstResults } from '../types'
import { DEFAULT_ESC_RATES, type EscCategory } from '../lib/escalation'
import { BORDER, CATEGORICAL, fmtEURm, fmtPct, INK, INK_SOFT, MUTED_FG, SURFACE_2, toFa } from '../lib/theme'
import { Card, CardTitle, Field, Segmented } from './ui'

/** fixed categorical slots, in the validated order — never re-sorted */
const LINE_COLOR: Record<string, string> = { material: CATEGORICAL[0], equipment: CATEGORICAL[1], labor: CATEGORICAL[2], services: CATEGORICAL[3], contingency: CATEGORICAL[6] }

/** Price escalation by cost category, to the month each part is actually spent. */
export function EscalationPanel({ inputs, results, onChange }: { inputs: EstFullInputs; results: EstResults; onChange: (next: EstFullInputs) => void }) {
  const o = inputs.overhead
  const eur = (usd: number) => usd * o.fxEurPerUsd
  const mode = o.escalationMode ?? 'fixed'
  const setOverhead = (patch: Partial<EstFullInputs['overhead']>) => onChange({ ...inputs, overhead: { ...o, ...patch } })
  const rates = { ...DEFAULT_ESC_RATES, ...(o.escRates ?? {}) }
  const d = results.escalationDetail

  const head = (
    <CardTitle icon={<TrendingUp size={15} />} title="تعدیل قیمت تا زمان هزینه‌کرد"
      hint="هر بخش به مصالح، تجهیزات، نیروی کار و خدمات تفکیک می‌شود؛ هر گروه نرخ سالانهٔ خودش را دارد و از امروز تا ماهی که واقعاً خرج می‌شود تعدیل می‌گیرد."
      right={<Segmented value={mode} onChange={(v) => setOverhead({ escalationMode: v, escRates: rates })} options={[['phased', 'به تفکیک اقلام'], ['fixed', 'درصد ثابت']]} />} />
  )

  if (mode !== 'phased' || !d) {
    return (
      <Card>
        {head}
        <div className="flex flex-wrap items-end gap-4">
          <div className="w-44"><Field label="ذخیرهٔ نوسان ارزی/تورمی" percent value={o.escalation} step={0.01} onChange={(v) => setOverhead({ escalation: v })} /></div>
          <p className="text-[11.5px] leading-relaxed flex-1 min-w-[220px]" style={{ color: MUTED_FG }}>
            اکنون {fmtPct(o.escalation)} ثابت از هزینهٔ پایه است؛ به طول دورهٔ طراحی و اجرا یا ترکیب اقلام پروژه بستگی ندارد.
          </p>
        </div>
      </Card>
    )
  }

  const max = Math.max(...d.lines.map((l) => l.escUsd), 1)
  return (
    <Card>
      {head}
      <div className="est-esc">
        {d.lines.map((l) => (
          <div key={l.key} className="est-esc-row">
            <span className="est-esc-name"><i style={{ background: LINE_COLOR[l.key] }} />{l.label}</span>
            {l.key === 'contingency'
              ? <span className="text-[11px] est-mono" style={{ color: MUTED_FG }}>میانگین {fmtPct(l.rate)}</span>
              : <label className="est-esc-rate"><input type="number" aria-label={`نرخ سالانهٔ ${l.label}`} className="est-input est-mono" step={0.5} min={0} max={50}
                  value={Math.round(rates[l.key as EscCategory] * 1000) / 10}
                  onChange={(e) => setOverhead({ escRates: { ...rates, [l.key]: Math.max(0, parseFloat(e.target.value || '0')) / 100 } })} /><span>٪ سالانه</span></label>}
            <span className="est-mono text-[11px]" style={{ color: MUTED_FG }}>روی {fmtEURm(eur(l.baseUsd))}</span>
            <span className="est-esc-bar"><b style={{ width: `${(l.escUsd / max) * 100}%`, background: LINE_COLOR[l.key] }} /></span>
            <b className="est-mono text-[12.5px]" style={{ color: INK }}>{fmtEURm(eur(l.escUsd))}</b>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-x-6 gap-y-1 mt-3 text-[11.5px]" style={{ color: INK_SOFT }}>
        <span>جمع تعدیل: <b className="est-mono" style={{ color: INK }}>{fmtEURm(eur(d.total))}</b> یورو</span>
        <span>معادل <b className="est-mono" style={{ color: INK }}>{fmtPct(d.total / (results.base || 1))}</b> هزینهٔ پایه</span>
        <span>میانهٔ هزینه‌کرد اجرا: ماه <b className="est-mono" style={{ color: INK }}>{toFa(Math.round(d.midMonth))}</b> از امروز</span>
      </div>
      <p className="text-[10.5px] mt-2 leading-relaxed" style={{ color: MUTED_FG }}>نرخ‌ها سالانه و بر حسب ارز خارجی‌اند و ماهانه مرکب می‌شوند. تأخیر در انتخاب پیمانکار یا طولانی شدن اجرا، تعدیل را بالا می‌برد.</p>
      <style>{ESC_STYLE}</style>
    </Card>
  )
}

const ESC_STYLE = `
  .est-esc { display: grid; gap: .35rem; }
  .est-esc-row { display: grid; grid-template-columns: minmax(0, 1.3fr) 104px 86px minmax(0, 1.4fr) 58px; align-items: center; gap: .7rem; padding: .35rem .55rem; border-radius: 10px; background: ${SURFACE_2}; border: 1px solid ${BORDER}; }
  .est-esc-name { display: flex; align-items: center; gap: .45rem; font-size: 12.5px; color: ${INK}; min-width: 0; }
  .est-esc-name i { width: 9px; height: 9px; border-radius: 3px; flex-shrink: 0; }
  .est-esc-rate { display: flex; align-items: center; gap: .3rem; font-size: 10px; color: ${MUTED_FG}; white-space: nowrap; }
  .est-esc-rate input { width: 58px; padding: .25rem .35rem; border-radius: 7px; background: color-mix(in srgb, var(--est-bg) 70%, transparent); border: 1px solid ${BORDER}; color: ${INK}; font-size: 12px; direction: ltr; text-align: center; }
  .est-esc-bar { height: 8px; border-radius: 99px; background: color-mix(in srgb, var(--est-ink) 5%, transparent); overflow: hidden; direction: ltr; }
  .est-esc-bar b { display: block; height: 100%; border-radius: 99px; transform-origin: left; animation: est-grow .7s var(--ease) both; }
  @media (max-width: 640px) { .est-esc-row { grid-template-columns: minmax(0, 1fr) 104px 58px; } .est-esc-row > :nth-child(3) { display: none; } .est-esc-bar { grid-column: 1 / -1; } }
`
