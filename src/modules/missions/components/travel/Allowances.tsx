import { useState } from 'react'
import { BadgeCheck, Calculator, ChevronDown, Pencil, RotateCcw, Save, TriangleAlert, X } from 'lucide-react'
import { faNum, shamsi } from '../../lib/fa'
import { calculateFor, COUNT_LABEL, isOverridden, LODGING_GROUPS, LODGING_LABEL, ZERO, type AllowanceRules, type Counts, type Leg, type LodgingType, type Participant, type Ticket } from '../../lib/travel'
import { approveAllowances, saveAllowance, type Allowance } from '../../repo/travelRepo'
import { claimAmounts, rial, type RateYear } from '../../lib/claim'
import { useTravelStore } from '../../store/useTravelStore'
import { Field, Pill } from '../ui'
import { faTime } from './inputs'

const KEYS = Object.keys(ZERO) as (keyof Counts)[]
const same = (a: Counts, b: Counts) => !isOverridden(a, b)

/**
 * Mission allowances per traveller: the calculated numbers (from the rules and the tickets, or the proposed times while
 * there is no ticket), the final numbers, and — when they differ — the reason. Both are stored; nothing is overwritten.
 */
export function AllowancesPanel({ missionId, legs, participants, tickets, rows, rules, canEdit, canApprove, startDate, rates }: {
  missionId: string; legs: Leg[]; participants: Participant[]; tickets: Ticket[]; rows: Allowance[]; rules: AllowanceRules; canEdit: boolean; canApprove: boolean
  /** for the money: the mission's start (its Jalali year picks the rates) and the yearly rates */
  startDate?: string; rates?: RateYear[]
}) {
  const run = useTravelStore((s) => s.run)
  const [edit, setEdit] = useState<{ pid: string; final: Counts; lodgingType: LodgingType | null; reason: string } | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const allSaved = participants.length > 0 && participants.every((p) => rows.some((r) => r.participantId === p.id))
  const pending = rows.some((r) => r.status === 'draft')

  async function save(p: Participant, final: Counts, lodgingType: LodgingType | null, reason: string) {
    const c = calculateFor(legs, tickets, p.id, rules)
    if ('error' in c) { setProblem(c.error); return }
    if (isOverridden(c.counts, final) && !reason.trim()) { setProblem('تعداد نهایی با مقدار محاسبه‌شده فرق دارد؛ دلیل را بنویسید.'); return }
    setBusy(true)
    const amounts = startDate && rates ? claimAmounts({ counts: final, lodgingType, legs, tickets, participantId: p.id, startDate, years: rates }) : null
    const ok = await run(() => saveAllowance({ missionId, participantId: p.id, computed: c.counts, final, lodgingType, reason, explanation: { start: c.start, end: c.end, hours: c.hours, lines: c.lines, rules }, amounts }))
    setBusy(false)
    if (ok) { setEdit(null); setProblem('') }
  }

  return (
    <div className="flex flex-col gap-3">
      {participants.map((p) => {
        const c = calculateFor(legs, tickets, p.id, rules)
        const row = rows.find((r) => r.participantId === p.id)
        const stale = row && !('error' in c) && !same(row.computed, c.counts)
        const editing = edit?.pid === p.id
        const shown: Counts = row ? row.final : 'error' in c ? ZERO : c.counts
        return (
          <article key={p.id} className="ms-card-flat p-4">
            <header className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <p className="text-[13px] font-extrabold">{p.fullName || '—'} {p.role === 'requester' && <span className="ms-muted font-normal">(متقاضی)</span>}</p>
              <span className="flex flex-wrap items-center gap-1.5">
                {row ? (row.status === 'approved' ? <Pill tone="good"><BadgeCheck size={12} aria-hidden /> تأیید شد {shamsi(row.approvedAt)}</Pill> : <Pill tone="info">ذخیره شده، منتظر تأیید امور اداری</Pill>) : <Pill>پیش‌محاسبه (ذخیره نشده)</Pill>}
                {row && isOverridden(row.computed, row.final) && <Pill tone="warn">اصلاح دستی</Pill>}
              </span>
            </header>

            {'error' in c ? <p className="text-[12px]" style={{ color: 'var(--ms-warn)' }}>{c.error}</p> : (
              <p className="ms-ink2 mb-2 text-[11.5px] leading-6">
                از {shamsi(c.start.date)} ساعت {faTime(c.start.time)} ({c.start.source === 'ticket' ? 'بلیت' : 'زمان پیشنهادی'}) تا {shamsi(c.end.date)} ساعت {faTime(c.end.time)} ({c.end.source === 'ticket' ? 'بلیت' : 'زمان پیشنهادی'}) — {faNum(c.hours)} ساعت
              </p>
            )}

            {editing ? (
              <div className="flex flex-col gap-3">
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                  {KEYS.map((k) => (
                    <Field key={k} label={COUNT_LABEL[k]} hint={'error' in c ? undefined : `محاسبه: ${faNum(c.counts[k])}`}>
                      <input className="ms-input text-center" type="number" min={0} step={k === 'days' ? 0.5 : 1} value={edit.final[k]} onChange={(e) => setEdit({ ...edit, final: { ...edit.final, [k]: Math.max(0, Number(e.target.value) || 0) } })} />
                    </Field>
                  ))}
                </div>
                <div className="grid gap-3 sm:grid-cols-[12rem_1fr]">
                  <Field label="نوع اسکان">
                    <select className="ms-select" value={edit.lodgingType ?? ''} onChange={(e) => setEdit({ ...edit, lodgingType: (e.target.value || null) as LodgingType | null })}>
                      <option value="">—</option>
                      {LODGING_GROUPS.map((g) => <optgroup key={g.label} label={g.label}>{g.types.map((k) => <option key={k} value={k}>{LODGING_LABEL[k]}</option>)}</optgroup>)}
                    </select>
                  </Field>
                  <Field label={`دلیل اصلاح${!('error' in c) && isOverridden(c.counts, edit.final) ? ' *' : ''}`}><input className="ms-input" value={edit.reason} onChange={(e) => setEdit({ ...edit, reason: e.target.value })} placeholder="مثلاً: ناهار روز دوم توسط کارفرما تأمین شد" /></Field>
                </div>
                {problem && <p role="alert" className="text-[12px]" style={{ color: 'var(--ms-bad)' }}>{problem}</p>}
                <div className="flex flex-wrap gap-2">
                  <button className="ms-btn ms-btn-primary ms-btn-sm" disabled={busy} onClick={() => save(p, edit.final, edit.lodgingType, edit.reason)}><Save size={14} aria-hidden /> ذخیره</button>
                  {!('error' in c) && <button className="ms-btn ms-btn-ghost ms-btn-sm" onClick={() => setEdit({ ...edit, final: { ...c.counts }, reason: '' })}><RotateCcw size={13} aria-hidden /> بازگشت به مقدار محاسبه‌شده</button>}
                  <button className="ms-btn ms-btn-ghost ms-btn-sm" onClick={() => { setEdit(null); setProblem('') }}><X size={14} aria-hidden /> انصراف</button>
                </div>
              </div>
            ) : (
              <>
                <div className="ms-scroll-x">
                  <table className="ms-ttable">
                    <thead><tr><th />{KEYS.map((k) => <th key={k} className="ms-c">{COUNT_LABEL[k]}</th>)}<th>نوع اسکان</th></tr></thead>
                    <tbody>
                      <tr><td className="ms-muted">محاسبه‌شده</td>{KEYS.map((k) => <td key={k} className="ms-c">{'error' in c ? '—' : faNum(c.counts[k])}</td>)}<td rowSpan={2}>{row?.lodgingType ? LODGING_LABEL[row.lodgingType] : '—'}</td></tr>
                      <tr><td className="font-bold">نهایی</td>{KEYS.map((k) => <td key={k} className="ms-c font-bold" style={row && !('error' in c) && row.final[k] !== c.counts[k] ? { color: 'var(--ms-warn)' } : undefined}>{row ? faNum(shown[k]) : '—'}</td>)}</tr>
                    </tbody>
                  </table>
                </div>
                {startDate && rates && (() => {
                  const a = claimAmounts({ counts: shown, lodgingType: row?.lodgingType ?? null, legs, tickets, participantId: p.id, startDate, years: rates })
                  return (
                    <div className="ms-scroll-x mt-2">
                      <table className="ms-ttable">
                        <thead><tr>{(['صبحانه', 'ناهار', 'شام', 'اسکان', 'ایاب‌وذهاب درون‌شهری', 'بلیت', 'جمع (ریال)'] as const).map((h) => <th key={h} className="ms-c">{h}</th>)}</tr></thead>
                        <tbody><tr>{[a.breakfast, a.lunch, a.dinner, a.lodging, a.transfer, a.tickets].map((v, i) => <td key={i} className="ms-c">{rial(v)}</td>)}<td className="ms-c font-black">{rial(a.total)}</td></tr></tbody>
                      </table>
                      {a.missing.length > 0 && <ul className="mt-1 text-[11.5px] leading-6" style={{ color: 'var(--ms-warn)' }}>{a.missing.map((m) => <li key={m}>• {m}</li>)}</ul>}
                    </div>
                  )
                })()}
                {row?.reason && <p className="ms-ink2 mt-2 text-[12px] leading-6">دلیل اصلاح: {row.reason}</p>}
                {stale && <p className="mt-2 flex items-center gap-1.5 text-[12px]" style={{ color: 'var(--ms-warn)' }}><TriangleAlert size={13} aria-hidden /> زمان‌ها پس از ذخیره تغییر کرده‌اند؛ محاسبهٔ جدید با مقدار ذخیره‌شده فرق دارد.</p>}
                <div className="mt-2 flex flex-wrap gap-2">
                  {!('error' in c) && <button className="ms-btn ms-btn-ghost ms-btn-sm" aria-expanded={open === p.id} onClick={() => setOpen(open === p.id ? null : p.id)}><ChevronDown size={13} aria-hidden /> روش محاسبه</button>}
                  {canEdit && !('error' in c) && (
                    <>
                      <button className="ms-btn ms-btn-sm" disabled={busy} onClick={() => save(p, row && !stale ? row.final : c.counts, row?.lodgingType ?? null, row && !stale ? row.reason : '')}><Calculator size={13} aria-hidden /> {row ? (stale ? 'به‌روزرسانی با محاسبهٔ جدید' : 'ذخیرهٔ دوباره') : 'ذخیرهٔ محاسبه'}</button>
                      <button className="ms-btn ms-btn-ghost ms-btn-sm" onClick={() => { setProblem(''); setEdit({ pid: p.id, final: { ...(row?.final ?? c.counts) }, lodgingType: row?.lodgingType ?? null, reason: row?.reason ?? '' }) }}><Pencil size={13} aria-hidden /> اصلاح دستی</button>
                    </>
                  )}
                </div>
                {open === p.id && !('error' in c) && (
                  <ul className="ms-ink2 mt-2 list-inside list-disc text-[11.5px] leading-6">
                    <li>روز: {faNum(c.hours)} ساعت ÷ ۲۴، {rules.dayMode === 'half' ? 'به نیم‌روز' : 'رو به بالا'} = {faNum(c.counts.days)}</li>
                    {c.lines.map((l) => <li key={l}>{faNum(l.replace(/^(\d{4}-\d{2}-\d{2})/, (d) => shamsi(d)))}</li>)}
                  </ul>
                )}
              </>
            )}
          </article>
        )
      })}

      {problem && !edit && <p role="alert" className="text-[12px]" style={{ color: 'var(--ms-bad)' }}>{problem}</p>}
      {canApprove && pending && (
        <div className="flex flex-wrap items-center gap-3">
          <button className="ms-btn ms-btn-primary" disabled={busy || !allSaved} onClick={async () => { setBusy(true); await run(() => approveAllowances(missionId)); setBusy(false) }}><BadgeCheck size={15} aria-hidden /> تأیید اقلام مشمول هزینه</button>
          {!allSaved && <span className="ms-muted text-[12px]">ابتدا محاسبهٔ همهٔ مسافران را ذخیره کنید.</span>}
        </div>
      )}
    </div>
  )
}
