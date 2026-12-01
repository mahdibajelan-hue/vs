import { useMemo, useState } from 'react'
import { Link2, Plus, Save } from 'lucide-react'
import { FORMS } from '../lib/formCatalog'
import { DR_PROFILE, thkKey, totalKey, unitFa, type DrGroup } from '../lib/drSheet'

const toLatin = (v: string) => v.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace('٫', '.').replace(/٬/g, '')
const faT = (g: string) => (Number.isFinite(Number(g)) ? Number(g).toLocaleString('fa-IR', { minimumFractionDigits: 3 }) : g)

/**
 * «مقادیر کل برگهٔ روزانه»: the total quantity of each operation of the line on the daily sheet — by wall thickness for
 * pipe delivery, stringing and welding (joints and metres), the metres of the route for the ground work — so the sheet
 * gives what remains and the percent. A counter linked to a price-list activity takes that activity's quantity (shown,
 * not entered here). A thickness total left empty: the operation's total is the sum of its thicknesses.
 */
export function DrTotalsEditor({ groups, totals, canEdit, onSave }: {
  /** the sheet as built (what is linked, which thicknesses are recorded) */ groups: DrGroup[]
  totals: Record<string, number>; canEdit: boolean; /** the changed totals (null = cleared) */ onSave: (changes: Record<string, number | null>) => Promise<boolean>
}) {
  const [draft, setDraft] = useState<Record<string, string>>({})
  const [added, setAdded] = useState<Record<string, string[]>>({})
  const [newThk, setNewThk] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState('')
  const rows = useMemo(() => DR_PROFILE.map((p) => {
    const f = FORMS.find((x) => x.key === p.form)
    const ms = p.metrics.map((k) => f?.metrics.find((m) => m.key === k)).filter((m) => !!m)
    const thick = ms.some((m) => m.groupBy)
    const g = groups.find((x) => x.formKey === p.form && x.title === p.title)
    const thks = new Set<string>()
    if (thick) {
      for (const s of g?.subs ?? []) if (!s.sum && s.lines[0]?.key) { const k = s.lines[0].key.split('|')[2]; if (k) thks.add(k) }
      for (const k of Object.keys(totals)) { const [fk, mk, t] = k.split('|'); if (fk === p.form && t && ms.some((m) => m.key === mk)) thks.add(t) }
      for (const t of added[`${p.form}|${p.title}`] ?? []) thks.add(t)
    }
    const linked = new Map<string, number>()
    for (const s of g?.subs ?? []) for (const l of s.lines) if (l.from === 'link' && l.total != null) linked.set(l.key, l.total)
    return { p, ms, thick, thks: [...thks].sort((a, b) => Number(a) - Number(b)), linked }
  }).filter((x) => x.ms.length), [groups, totals, added])
  const val = (k: string) => (k in draft ? draft[k] : totals[k] ? String(totals[k]) : '')
  const dirty = Object.keys(draft).length > 0
  const save = async () => {
    const changes: Record<string, number | null> = {}
    for (const [k, v] of Object.entries(draft)) { const x = Number(toLatin(v).replace(/,/g, '')); changes[k] = v.trim() === '' || !Number.isFinite(x) || x <= 0 ? null : x }
    setBusy(true); const ok = await onSave(changes); setBusy(false)
    if (ok) { setDraft({}); setMsg('ذخیره شد.') } else setMsg('ذخیره نشد.')
  }
  const input = (k: string, linked: Map<string, number>, ph = '') => linked.has(k)
    ? <span className="drt-link" title="از فعالیت متصل در فهرست‌بها"><Link2 size={12} aria-hidden /> {linked.get(k)!.toLocaleString('fa-IR')}</span>
    : <input type="text" inputMode="decimal" dir="ltr" value={val(k)} placeholder={ph} disabled={!canEdit} onChange={(e) => setDraft((d) => ({ ...d, [k]: e.target.value }))} aria-label="مقدار کل" />
  return (
    <details className="im-card drt">
      <summary><b>مقادیر کل برگهٔ روزانه</b> <small className="sub">مقدار کل عملیات خط به تفکیک ضخامت؛ مبنای «مقدار باقیمانده» و «درصد پیشرفت» گزارش روزانه</small></summary>
      <div className="drt-list">
        {rows.map(({ p, ms, thick, thks, linked }) => {
          const id = `${p.form}|${p.title}`
          return (
            <section key={id} className="drt-op">
              <header><b>{p.title}</b></header>
              <div className="drt-row drt-units"><span>{thick ? 'ضخامت' : ''}</span>{ms.map((m) => <small key={m.key}>{unitFa(m.unit)}</small>)}</div>
              {thick && thks.map((t) => (
                <div key={t} className="drt-row"><span dir="ltr">{faT(t)}″</span>{ms.map((m) => <label key={m.key}>{input(totalKey(p.form, m.key, m.groupBy ? t : ''), linked)}</label>)}</div>
              ))}
              <div className="drt-row drt-sum"><span>{thick && thks.length ? 'مجموع' : 'کل'}</span>{ms.map((m) => <label key={m.key}>{input(totalKey(p.form, m.key, ''), linked, thick && thks.length ? 'جمع ضخامت‌ها' : '')}</label>)}</div>
              {thick && canEdit && (
                <div className="drt-add">
                  <input type="text" inputMode="decimal" dir="ltr" placeholder="0.406" value={newThk[id] ?? ''} onChange={(e) => setNewThk((x) => ({ ...x, [id]: e.target.value }))} aria-label={`ضخامت تازه برای ${p.title}`} />
                  <button type="button" className="im-btn im-btn-sm" onClick={() => { const t = thkKey(toLatin(newThk[id] ?? '')); if (!t || !Number.isFinite(Number(t)) || Number(t) <= 0) return; setAdded((x) => ({ ...x, [id]: [...(x[id] ?? []), t] })); setNewThk((x) => ({ ...x, [id]: '' })) }}><Plus size={12} /> ضخامت</button>
                </div>
              )}
            </section>
          )
        })}
      </div>
      {canEdit && <div className="drt-foot"><button type="button" className="im-btn im-btn-sm im-btn-primary" disabled={!dirty || busy} onClick={() => void save()}><Save size={13} /> {busy ? 'در حال ذخیره…' : 'ذخیرهٔ مقادیر کل'}</button>{msg && <span className="sub" role="status">{msg}</span>}</div>}
    </details>
  )
}
