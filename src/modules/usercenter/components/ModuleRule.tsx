import { useState } from 'react'
import { Link2, Loader2, Power, TrendingDown, TrendingUp } from 'lucide-react'
import { groupImpact, groupOf, setModuleRule, useModuleRules, type ImpactItem, type RuleImpact } from '../lib/rules'
import { lines } from '../lib/ruleText'
import { faNum } from '../lib/format'
import { ConfirmDialog, Drawer, useToast } from './ui'

const THING: Record<string, string> = { risk: 'ریسکی', issues: 'مسئله‌ای', change: 'اجرای تغییری' }

/** the projects of one change, under the position held there */
const byPosition = (rows: ImpactItem[]) => {
  const m = new Map<string, string[]>()
  for (const r of rows) { const k = r.positions.length ? r.positions.join('، ') : 'بدون سمت در پروژه'; m.set(k, [...(m.get(k) ?? []), r.project]) }
  return [...m.entries()]
}

/** beside a module in the table: does it already follow the table? The press shows who gains and who loses, and the switch is there. */
export function ModuleRule({ module, labels, base }: { module: string; labels: Record<string, string>; base: boolean }) {
  const group = groupOf(module), label = group.map((m) => labels[m] ?? m).join('»، «')
  const notify = useToast()
  const on = useModuleRules((s) => !!s.on[module])
  const [impact, setImpact] = useState<RuleImpact | null>(null)
  const [busy, setBusy] = useState(false)
  const [ask, setAsk] = useState(false)
  const open = async () => {
    setBusy(true)
    const r = await groupImpact(module)
    setBusy(false)
    if (r) setImpact(r); else notify('فهرست اثر ساخته نشد؛ دوباره تلاش کنید', 'bad')
  }
  const set = async (v: boolean) => {
    const err = await setModuleRule(module, v)
    notify(err || (v ? `از این پس «${label}» از همین جدول پیروی می‌کند` : `«${label}» به قاعدهٔ قبلی برگشت`), err ? 'bad' : 'ok')
    if (!err) { setAsk(false); setImpact(null) }
  }
  const people = impact?.people ?? []
  const losers = people.filter((p) => lines(p.items).some((l) => l.lose)).length, gainers = people.filter((p) => lines(p.items).some((l) => l.gain)).length
  return (
    <>
      <button type="button" className={`uc-rule${on ? ' is-on' : ''}`} onClick={() => void open()} disabled={busy} title={on ? 'این ماژول از همین جدول پیروی می‌کند' : 'این ماژول هنوز نقش داخلی خودش را ملاک می‌گیرد؛ ببینید با تابع‌شدن چه عوض می‌شود'}>
        {busy ? <Loader2 size={11} className="animate-spin" /> : <Link2 size={11} />} {on ? 'تابع جدول' : 'هنوز تابع جدول نیست'}
      </button>
      {impact && (
        <Drawer title={group.length > 1 ? (on ? `این ${faNum(group.length)} ماژول از جدول پیروی می‌کنند` : `اگر این ${faNum(group.length)} ماژول تابع جدول شوند`) : on ? `«${label}» از جدول پیروی می‌کند` : `اگر «${label}» تابع جدول شود`} subtitle={on || !impact.base ? undefined : `${faNum(losers)} نفر چیزی از دست می‌دهند · ${faNum(gainers)} نفر چیزی به دست می‌آورند · ${faNum(impact.compared)} نفر بررسی شدند`} onClose={() => setImpact(null)}
          footer={on ? <button className="uc-btn uc-btn-danger" onClick={() => void set(false)}><Power size={14} /> برگشت به قاعدهٔ قبلی</button>
            : <button className="uc-btn uc-btn-primary" onClick={() => setAsk(true)} disabled={!base || !impact.base}><Power size={14} /> تابع جدول کن</button>}>
          <p className="m-0 text-[12.5px] leading-7" style={{ color: 'var(--uc-ink-2)' }}>
            {on ? 'هر کس در هر پروژه همان سطحی را دارد که سمتش در این جدول می‌دهد، یا سطحی که در پرونده‌اش دستی تعیین شده است.'
              : 'هنوز چیزی تغییر نکرده است. هر کس در هر پروژه همان سطحی را خواهد داشت که سمتش در این جدول می‌دهد. اگر چیزی از این فهرست درست نیست، اول سطح آن سمت را در جدول یا سطح آن فرد را در پرونده‌اش عوض کنید و دوباره همین فهرست را باز کنید.'}
          </p>
          {group.length > 1 && <p className="uc-pa-note" style={{ margin: '8px 0 0' }}>«{label}» نقش مشترک دارند و با هم روشن یا خاموش می‌شوند.</p>}
          {!on && !impact.base && <p className="uc-gap">قاعدهٔ سمت خاموش است. اول آن را از بالای همین جدول روشن کنید؛ بعد فهرست افراد اینجا می‌آید.</p>}
          {!on && impact.base && (
            <ul className="mt-3 flex flex-col gap-2 p-0" style={{ listStyle: 'none' }}>
              {people.map((p) => (
                <li key={p.id} className="uc-pa-person">
                  <p className="m-0"><b>{p.name}</b></p>
                  {lines(p.items).map((l) => (
                    <div key={(l.module ?? '') + l.lose + l.gain} className="mt-1.5 text-[12px] leading-6">
                      <p className="m-0 flex flex-wrap items-center gap-1">
                        {l.module && <b className="text-[11.5px]">{labels[l.module]}:</b>}
                        {l.lose && <span className="uc-pa-tag is-loss"><TrendingDown size={11} style={{ verticalAlign: -1 }} /> از دست می‌دهد: {l.lose}</span>}
                        {l.gain && <span className="uc-pa-tag is-gain"><TrendingUp size={11} style={{ verticalAlign: -1 }} /> به دست می‌آورد: {l.gain}</span>}
                      </p>
                      {byPosition(l.rows).map(([pos, names]) => names.length <= 2
                        ? <small key={pos} className="block" style={{ color: 'var(--uc-muted)' }}>{pos}: {names.join('؛ ')}</small>
                        : <details key={pos} className="uc-rule-more"><summary>{pos} در {faNum(names.length)} پروژه</summary><small style={{ color: 'var(--uc-muted)' }}>{names.join('؛ ')}</small></details>)}
                      {THING[module] && l.lose && l.rows.some((r) => r.named) && <small className="block" style={{ color: 'var(--uc-ink-2)' }}>{l.rows.some((r) => r.named && (r.closed || (module === 'risk' && !r.after))) ? `${THING[module]} به نام اوست ولی دیگر آن را نخواهد دید؛ پیش از روشن کردن، سمتش را ثبت کنید.` : `روی ${THING[module]} که به نام خودش است همچنان می‌تواند کار کند.`}</small>}
                    </div>
                  ))}
                </li>
              ))}
              {!people.length && <li className="uc-eyebrow">برای هیچ‌کس تغییری نیست.</li>}
            </ul>
          )}
        </Drawer>
      )}
      {ask && <ConfirmDialog tone="primary" title={`«${label}» تابع جدول شود؟`} confirmLabel="تابع جدول کن" description={`${faNum(losers)} نفر چیزی از دست می‌دهند و ${faNum(gainers)} نفر چیزی به دست می‌آورند. هیچ داده‌ای پاک نمی‌شود و هر وقت خواستید می‌توانید از همین جا به قاعدهٔ قبلی برگردید.`} onClose={() => setAsk(false)} onConfirm={() => set(true)} />}
    </>
  )
}
