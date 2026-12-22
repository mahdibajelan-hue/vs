import { useEffect, useMemo, useState } from 'react'
import { Download, Loader2, Search } from 'lucide-react'
import { supabase } from '../../../lib/supabaseClient'

/** one row of im_notif_delivery_report: one issue × one person × one channel */
interface Row {
  issue_id: string; issue_code: string; issue_title: string; project_id: string; project_name: string; issue_stage: string
  recipient_id: string; recipient_name: string; bale_linked: boolean; channel: string
  alerts: number; delivered: number; read_count: number; waiting: number; not_sent: number
  first_at: string; last_at: string; first_read_at: string | null; max_level: number; rules: string[]; last_error: string | null
}
const CH: Record<string, string> = { in_app: 'درون‌برنامه', messenger: 'بله', sms: 'پیامک', email: 'ایمیل', push: 'Push' }
const RULE: Record<string, string> = {
  assigned: 'ارجاع', approval_requested: 'درخواست تأیید', extension_requested: 'درخواست تمدید', reopened: 'بازگشایی', due_soon: 'نزدیک سررسید',
  overdue: 'گذشتن از سررسید', overdue_critical: 'تأخیر شدید', blocked_long: 'انسداد طولانی', stale: 'بی‌حرکت', response_sla: 'مهلت پاسخ',
  verify_waiting: 'منتظر تأیید', decision_overdue: 'تصمیم معوق', manual_reminder: 'یادآوری دستی',
}
const fa = (n: number) => n.toLocaleString('fa-IR')
const when = (iso: string | null) => {
  if (!iso) return ''
  try { return new Intl.DateTimeFormat('fa-IR-u-ca-persian', { day: 'numeric', month: 'short', year: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Tehran' }).format(new Date(iso)) } catch { return iso.slice(0, 16) }
}

/**
 * «سابقهٔ ارسال هشدارها»: for every issue, who was alerted, by which channel, how many times, first and last time and
 * whether they read it — so «I was not told» can be checked. Admins and managers of the issue's project see it.
 */
export function DeliveryReport() {
  const [days, setDays] = useState(90)
  const [rows, setRows] = useState<Row[] | null>(null)
  const [err, setErr] = useState('')
  const [q, setQ] = useState('')
  const [project, setProject] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const [shown, setShown] = useState(25)

  useEffect(() => {
    setRows(null); setErr('')
    supabase.rpc('im_notif_delivery_report', { p_days: days }).then(({ data, error }) => {
      if (error) { setErr('گزارش خوانده نشد.'); setRows([]) } else setRows((data ?? []) as Row[])
    })
  }, [days])

  const projects = useMemo(() => [...new Map((rows ?? []).map((r) => [r.project_id, r.project_name])).entries()], [rows])
  // issue → person → channels
  const issues = useMemo(() => {
    const term = q.trim()
    const m = new Map<string, { code: string; title: string; project: string; stage: string; last: string; people: Map<string, { name: string; bale: boolean; ch: Row[] }> }>()
    for (const r of rows ?? []) {
      if (project && r.project_id !== project) continue
      if (term && ![r.issue_code, r.issue_title, r.recipient_name].some((x) => (x ?? '').includes(term))) continue
      const it = m.get(r.issue_id) ?? { code: r.issue_code, title: r.issue_title, project: r.project_name, stage: r.issue_stage, last: r.last_at, people: new Map() }
      if (r.last_at > it.last) it.last = r.last_at
      const p = it.people.get(r.recipient_id) ?? { name: r.recipient_name || '—', bale: r.bale_linked, ch: [] }
      p.ch.push(r); it.people.set(r.recipient_id, p); m.set(r.issue_id, it)
    }
    return [...m.entries()].sort((a, b) => b[1].last.localeCompare(a[1].last))
  }, [rows, q, project])

  const exportCsv = () => {
    const head = ['پروژه', 'کد مسئله', 'عنوان', 'گیرنده', 'کانال', 'تعداد هشدار', 'رسیده/ارسال‌شده', 'خوانده‌شده', 'در صف', 'ارسال‌نشده', 'اولین', 'آخرین', 'اولین خواندن', 'بیشترین سطح تشدید', 'قاعده‌ها', 'بله وصل است']
    const lines = (rows ?? []).filter((r) => !project || r.project_id === project).map((r) => [r.project_name, r.issue_code, r.issue_title, r.recipient_name, CH[r.channel] ?? r.channel, r.alerts, r.delivered, r.read_count, r.waiting, r.not_sent, when(r.first_at), when(r.last_at), when(r.first_read_at), r.max_level, r.rules.map((x) => RULE[x] ?? x).join('، '), r.bale_linked ? 'بله' : 'خیر'])
    const csv = '﻿' + [head, ...lines].map((l) => l.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    a.download = `alert-delivery-${new Date().toISOString().slice(0, 10)}.csv`
    a.click(); URL.revokeObjectURL(a.href)
  }

  return (
    <div className="im-card">
      <div className="im-section-title">سابقهٔ ارسال هشدارها</div>
      <div className="im-helper" style={{ marginBottom: 10 }}>برای هر مسئله: هشدار به چه کسانی، از چه راهی، چند بار و چه زمانی رفته و آیا خوانده شده است. «درون‌برنامه» همان لحظه در زنگولهٔ فرد نمایش داده می‌شود؛ بله، پیامک و ایمیل فقط وقتی «ارسال‌شده» حساب می‌شوند که واقعاً فرستاده شده باشند.</div>
      <div className="im-dr-bar">
        <label className="im-dr-search"><Search size={14} aria-hidden /><input value={q} onChange={(e) => { setQ(e.target.value); setShown(25) }} placeholder="کد، عنوان مسئله یا نام فرد" aria-label="جستجو" /></label>
        <select value={project} onChange={(e) => setProject(e.target.value)} aria-label="پروژه"><option value="">همهٔ پروژه‌ها</option>{projects.map(([id, n]) => <option key={id} value={id}>{n || '—'}</option>)}</select>
        <select value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="بازه"><option value={30}>۳۰ روز اخیر</option><option value={90}>۹۰ روز اخیر</option><option value={365}>یک سال اخیر</option></select>
        <button className="im-btn im-btn-sm" disabled={!rows?.length} onClick={exportCsv}><Download size={13} aria-hidden /> خروجی اکسل</button>
      </div>
      {err && <div className="im-notice bad">{err}</div>}
      {rows === null ? <div className="im-helper"><Loader2 size={13} className="animate-spin" aria-hidden /> در حال خواندن…</div>
        : !issues.length ? <div className="im-helper">{rows.length ? 'موردی با این جستجو پیدا نشد.' : 'در این بازه هشداری ثبت نشده است، یا شما مدیر پروژه‌ای در مدیریت موانع و اقدامات نیستید.'}</div>
        : <div className="im-dr-list">{issues.slice(0, shown).map(([id, it]) => {
          const total = [...it.people.values()].reduce((s, p) => s + p.ch.reduce((x, c) => x + c.alerts, 0), 0)
          const isOpen = open === id
          return (
            <div key={id} className="im-dr-issue">
              <button className="im-dr-head" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : id)}>
                <span className="im-dr-code">{it.code}</span>
                <span className="im-dr-title">{it.title}<small>{it.project}</small></span>
                <span className="im-dr-sum">{fa(it.people.size)} نفر · {fa(total)} هشدار<small>آخرین: {when(it.last)}</small></span>
              </button>
              {isOpen && (
                <div className="im-table-wrap" style={{ border: 'none' }}><table className="im-table im-dr-table">
                  <thead><tr><th>گیرنده</th><th>کانال‌ها (تعداد · وضعیت)</th><th>اولین</th><th>آخرین</th><th>اولین خواندن</th><th>قاعده‌ها</th></tr></thead>
                  <tbody>{[...it.people.entries()].map(([pid, p]) => {
                    const first = p.ch.reduce((m, c) => (c.first_at < m ? c.first_at : m), p.ch[0].first_at)
                    const last = p.ch.reduce((m, c) => (c.last_at > m ? c.last_at : m), p.ch[0].last_at)
                    const read = p.ch.map((c) => c.first_read_at).filter(Boolean).sort()[0] ?? null
                    const lvl = Math.max(...p.ch.map((c) => c.max_level))
                    return (
                      <tr key={pid}>
                        <td><b>{p.name}</b>{!p.bale && <div className="im-helper">بله وصل نیست</div>}</td>
                        <td><span className="im-dr-chs">{p.ch.map((c) => (
                          <span key={c.channel} className={`im-dr-ch ${c.delivered ? 'ok' : c.waiting ? 'wait' : 'no'}`} title={c.last_error ?? ''}>
                            {CH[c.channel] ?? c.channel} {fa(c.alerts)}
                            {c.channel === 'in_app' ? (c.read_count ? ` · ${fa(c.read_count)} خوانده` : ' · خوانده نشده') : c.delivered ? ` · ${fa(c.delivered)} ارسال` : ''}
                            {c.waiting ? ` · ${fa(c.waiting)} در صف` : ''}{c.not_sent ? ` · ${fa(c.not_sent)} ارسال‌نشده` : ''}
                          </span>))}</span></td>
                        <td>{when(first)}</td><td>{when(last)}</td><td>{read ? when(read) : '—'}</td>
                        <td style={{ fontSize: 11.5 }}>{[...new Set(p.ch.flatMap((c) => c.rules))].map((x) => RULE[x] ?? x).join('، ')}{lvl > 0 ? ` · تا سطح ${fa(lvl)}` : ''}</td>
                      </tr>
                    )
                  })}</tbody>
                </table></div>
              )}
            </div>
          )
        })}{issues.length > shown && <button className="im-btn im-btn-sm" style={{ alignSelf: 'center' }} onClick={() => setShown((n) => n + 25)}>نمایش {fa(Math.min(25, issues.length - shown))} مسئلهٔ دیگر (از {fa(issues.length - shown)})</button>}</div>}
    </div>
  )
}
