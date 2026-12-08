import { useMemo, useState } from 'react'
import { Brain, Send } from 'lucide-react'
import type { RplProject } from '../store/useRplStore'
import { answer, type Answer, type Ctx } from '../lib/assistant'
import { sensitivity, weightedSum, why, type Alternative } from '../lib/mcda'
import { Empty } from './shared'
import { metricsOf, useRouteRows } from './facts'

const EXAMPLES = [
  'کدام بخش مسیر از نظر شیب بیشترین ریسک را دارد؟',
  'کدام مسیر کمترین هزینهٔ تملک را خواهد داشت؟',
  'با حذف تقاطع رودخانه شماره ۱، چه تغییری در هزینه ایجاد می‌شود؟',
  'آیا مسیر کم‌ریسک از نظر ریسک ژئوتکنیکی مناسب‌تر است؟',
  'کدام مسیر برای اجرای EPC مناسب‌تر است؟',
  'نقاط بحرانی مسیر اولیه کجاست؟',
]

/** «دستیار هوشمند»: questions answered only from the project's computed analyses, with the data used and the gaps */
export function AssistantPage({ project }: { project: RplProject | null }) {
  const { rows, settings } = useRouteRows(project)
  const [q, setQ] = useState('')
  const [focus, setFocus] = useState<string | null>(null)
  const [log, setLog] = useState<{ q: string; a: Answer }[]>([])
  const ctx: Ctx = useMemo(() => {
    const analysed = rows.filter((r) => r.result)
    const alts: Alternative[] = analysed.map((r) => ({ id: r.route.id, name: r.route.name, values: metricsOf(r) }))
    const ok = alts.length > 1
    return {
      routes: analysed.map((r) => r.facts),
      ranking: ok ? weightedSum(alts, settings.weights).sort((a, b) => b.score - a.score) : null,
      why: ok ? why(alts, settings.weights) : null,
      sensitivity: ok ? sensitivity(alts, settings.weights).map((s) => ({ key: s.key, flips: s.flips })) : null,
      rates: settings.rates, focus: focus ?? analysed[0]?.route.id ?? null,
    }
  }, [rows, settings, focus])
  if (!project) return <Empty title="یک پروژه انتخاب کنید" />
  const ask = (text: string) => { if (!text.trim()) return; setLog((l) => [...l, { q: text, a: answer(text, ctx) }]); setQ('') }

  return (
    <div className="rpl-stack">
      <section className="rpl-card">
        <div className="rpl-card-head">
          <b><Brain size={15} /> دستیار تحلیل مسیر</b>
          {ctx.routes.length > 1 && <select className="rpl-input is-small" value={ctx.focus ?? ''} onChange={(e) => setFocus(e.target.value)} aria-label="مسیر مورد نظر">{ctx.routes.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select>}
        </div>
        <p className="rpl-hint">پاسخ‌ها فقط از نتایج محاسبه‌شدهٔ همین پروژه ساخته می‌شوند (تحلیل مکانی، شیب، ریسک، برآورد هزینه، مقایسهٔ چندمعیاره) و زیر هر پاسخ داده‌های استفاده‌شده و کمبودها آمده است. دستیار مسیر را تصویب نمی‌کند و چیزی را که داده‌اش نیست حدس نمی‌زند.</p>
        {!ctx.routes.length && <p className="rpl-err">هنوز هیچ مسیری تحلیل نشده است؛ ابتدا در «تحلیل مکانی و ریسک» تحلیل را اجرا کنید.</p>}
        <div className="rpl-chips">{EXAMPLES.map((e) => <button key={e} type="button" className="rpl-chip" onClick={() => ask(e)}>{e}</button>)}</div>
      </section>
      <section className="rpl-card">
        <div className="rpl-chat" aria-live="polite">
          {log.length === 0 && <p className="rpl-meta">پرسش خود را بنویسید یا یکی از نمونه‌ها را بزنید.</p>}
          {log.map((m, i) => (
            <div key={i} className="rpl-stack" style={{ gap: '.35rem' }}>
              <div className="rpl-msg is-q">{m.q}</div>
              <div className="rpl-msg is-a">{m.a.text}
                {m.a.basis.length > 0 && <small>مبنا: {m.a.basis.join('؛ ')}</small>}
                {m.a.uncertainty.length > 0 && <small>عدم قطعیت: {m.a.uncertainty.join(' ')}</small>}
              </div>
            </div>
          ))}
        </div>
        <form className="rpl-row" onSubmit={(e) => { e.preventDefault(); ask(q) }}>
          <input className="rpl-input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="پرسش دربارهٔ مسیرها…" aria-label="پرسش" />
          <button type="submit" className="rpl-btn is-primary" disabled={!q.trim()}><Send size={14} /> بپرس</button>
        </form>
      </section>
    </div>
  )
}
