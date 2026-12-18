import { useCallback, useEffect, useMemo, useState } from 'react'
import { AlertTriangle, CheckCircle2, ChevronDown, Loader2, MessageSquareText, RefreshCw, Repeat2, Search, Users } from 'lucide-react'
import { supabase } from '../../lib/supabaseClient'
import { formatJalaliFa } from '../../lib/jalali'

type Bot = 'office' | 'missions'
interface Row { id: number; bot: Bot; chat_id: number; user_id: string | null; recipient: string | null; kind: string; ref: string | null; method: string; preview: string | null; ok: boolean; error: string | null; sent_at: string }

const BOT_FA: Record<Bot, string> = { office: 'دفتریار', missions: 'ماموریت‌یار' }
/** what each kind of message is, as the bots record it */
const KIND_FA: Record<string, string> = {
  reply: 'پاسخ ربات', test: 'پیام آزمایشی', reminder: 'یادآوری',
  invite: 'دعوت‌نامهٔ جلسه', invite_moved: 'تغییر زمان جلسه (مدعو)', invite_cancelled: 'لغو جلسه (مدعو)', invite_prep: 'یادآوری جلسه (مدعو)',
  meeting_moved: 'تغییر زمان جلسه', meeting_cancelled: 'لغو جلسه', meeting_prep: 'یادآوری پیش از جلسه',
  request_approved: 'پذیرش درخواست', request_rejected: 'رد درخواست', request_referred: 'ارجاع درخواست', request_closed: 'بستن درخواست',
  day_brief: 'برنامهٔ صبحگاهی', day_close: 'جمع‌بندی پایان روز',
  mn_chair: 'صورت‌جلسه: تأیید رئیس', mn_sign: 'صورت‌جلسه: تأیید حاضرین', mn_returned: 'صورت‌جلسه: برگشت', mn_published: 'صورت‌جلسه: ابلاغ', mn_due: 'مصوبه: سررسید', mn_amended: 'صورت‌جلسه: اصلاح',
  travel_card: 'کارت سفر', ticket: 'اطلاعات بلیت', morning: 'برنامهٔ روز بازدید', night: 'یادآوری گزارش شبانه',
}
const STAGE_FA: Record<string, string> = {
  submit_request: 'ارسال درخواست مأموریت', approve_request: 'تأیید درخواست', reject_request: 'رد درخواست', return_request: 'برگشت درخواست',
  send_ticket_request: 'درخواست بلیت', issue_ticket: 'صدور بلیت', return_ticket: 'برگشت درخواست بلیت', request_return: 'بلیت برگشت',
  start_debrief: 'آغاز گزارش', submit_report: 'ارسال گزارش', approve_report: 'تأیید گزارش', return_report: 'برگشت گزارش', waive_report: 'کلیم بدون گزارش',
  approve_allowances: 'تأیید حق مأموریت', claim_requester: 'امضای کلیم متقاضی', claim_manager: 'تأیید کلیم مجری', claim_return: 'برگشت کلیم', approve_claim: 'ثبت نهایی کلیم',
  cancel: 'لغو مأموریت', step_back: 'برگشت به مرحلهٔ قبل',
}
const kindFa = (k: string) => (k.startsWith('stage:') ? `مرحله: ${STAGE_FA[k.slice(6)] ?? k.slice(6)}` : KIND_FA[k] ?? k)
const fa = (s: string | number) => String(s).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d])
const when = (iso: string) => `${formatJalaliFa(iso.slice(0, 10))}، ساعت ${fa(new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }))}`
const PERIODS = [{ d: 1, fa: '۲۴ ساعت' }, { d: 7, fa: '۷ روز' }, { d: 30, fa: '۳۰ روز' }, { d: 90, fa: '۹۰ روز' }]
const PAGE = 400

/**
 * «تاریخچهٔ ارتباط با بله»: every message the system's Bale bots sent (bale_log), newest first. Who it went to, when, what
 * kind and for which record, whether Bale took it, and how many times the same text went to the same person; or the same
 * history summed up per recipient. `bots` limits it to one bot (the office page shows the office bot, missions its own).
 */
export function BaleHistory({ bots = ['office', 'missions'] }: { bots?: Bot[] }) {
  const [rows, setRows] = useState<Row[]>([])
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState<string | null>(null)
  const [days, setDays] = useState(7)
  const [bot, setBot] = useState<Bot | 'all'>(bots.length === 1 ? bots[0] : 'all')
  const [onlyFailed, setOnlyFailed] = useState(false)
  const [q, setQ] = useState('')
  const [view, setView] = useState<'messages' | 'people'>('messages')
  const [open, setOpen] = useState<number | null>(null)
  const [more, setMore] = useState(false)

  const load = useCallback(async (append = false) => {
    setLoading(true); setErr(null)
    const since = new Date(Date.now() - days * 86_400_000).toISOString()
    let qb = supabase.from('bale_log').select('*').gte('sent_at', since).in('bot', bot === 'all' ? bots : [bot]).order('sent_at', { ascending: false })
    if (onlyFailed) qb = qb.eq('ok', false)
    if (append && rows.length) qb = qb.lt('sent_at', rows[rows.length - 1].sent_at)
    const { data, error } = await qb.limit(PAGE)
    if (error) setErr(/relation|does not exist|schema cache/.test(error.message) ? 'جدول تاریخچه هنوز روی سرور ساخته نشده است؛ پس از به‌روزرسانی پایگاه داده دوباره امتحان کنید.' : error.message)
    const got = (data ?? []) as Row[]
    setRows((r) => (append ? [...r, ...got] : got)); setMore(got.length === PAGE); setLoading(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [days, bot, onlyFailed, bots.join()])
  useEffect(() => { void load() }, [load])

  const shown = useMemo(() => {
    const s = q.trim()
    return s ? rows.filter((r) => [r.recipient, r.ref, r.preview, kindFa(r.kind)].some((x) => x?.includes(s))) : rows
  }, [rows, q])
  // how many times the same text went to the same chat (in what is loaded)
  const repeats = useMemo(() => {
    const m = new Map<string, number>()
    for (const r of rows) { const k = `${r.bot}|${r.chat_id}|${r.preview ?? ''}`; m.set(k, (m.get(k) ?? 0) + 1) }
    return m
  }, [rows])
  const people = useMemo(() => {
    const m = new Map<string, { name: string; bots: Set<Bot>; n: number; failed: number; last: string; kinds: Map<string, number> }>()
    for (const r of shown) {
      const k = r.user_id ?? `c${r.chat_id}`
      const p = m.get(k) ?? { name: fa(r.recipient ?? `چت ${r.chat_id}`), bots: new Set<Bot>(), n: 0, failed: 0, last: r.sent_at, kinds: new Map() }
      p.n++; if (!r.ok) p.failed++; p.bots.add(r.bot); if (r.sent_at > p.last) p.last = r.sent_at
      p.kinds.set(kindFa(r.kind), (p.kinds.get(kindFa(r.kind)) ?? 0) + 1)
      m.set(k, p)
    }
    return [...m.entries()].sort((a, b) => b[1].n - a[1].n)
  }, [shown])
  const failed = shown.filter((r) => !r.ok).length
  const repeated = shown.filter((r) => (repeats.get(`${r.bot}|${r.chat_id}|${r.preview ?? ''}`) ?? 1) > 1).length

  return (
    <section className="bh">
      <style>{CSS}</style>
      <header className="bh-head">
        <div><b><MessageSquareText size={16} aria-hidden /> تاریخچهٔ ارتباط با بله</b><small>هر پیامی که ربات‌های سامانه در بله فرستاده‌اند: گیرنده، زمان، موضوع، تعداد دفعات و نتیجهٔ ارسال.</small></div>
        <button type="button" className="bh-btn" onClick={() => void load()} disabled={loading} aria-label="تازه‌سازی">{loading ? <Loader2 size={14} className="bh-spin" /> : <RefreshCw size={14} />} تازه‌سازی</button>
      </header>

      <div className="bh-tools">
        {bots.length > 1 && <div className="bh-seg" role="tablist" aria-label="ربات">
          {(['all', ...bots] as const).map((b) => <button key={b} type="button" role="tab" aria-selected={bot === b} className={bot === b ? 'is-on' : ''} onClick={() => setBot(b)}>{b === 'all' ? 'همهٔ ربات‌ها' : BOT_FA[b]}</button>)}
        </div>}
        <div className="bh-seg" role="tablist" aria-label="بازه">
          {PERIODS.map((p) => <button key={p.d} type="button" role="tab" aria-selected={days === p.d} className={days === p.d ? 'is-on' : ''} onClick={() => setDays(p.d)}>{p.fa}</button>)}
        </div>
        <label className="bh-check"><input type="checkbox" checked={onlyFailed} onChange={(e) => setOnlyFailed(e.target.checked)} /> فقط ناموفق‌ها</label>
        <label className="bh-search"><Search size={14} aria-hidden /><input type="search" placeholder="جستجو: گیرنده، کد مأموریت یا جلسه، متن…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="جستجو در تاریخچه" /></label>
      </div>

      <div className="bh-stats">
        <div><small>پیام فرستاده‌شده</small><b>{fa(shown.length)}{more ? '+' : ''}</b></div>
        <div><small>گیرنده</small><b>{fa(people.length)}</b></div>
        <div className={failed ? 'is-bad' : ''}><small>ناموفق</small><b>{fa(failed)}</b></div>
        <div><small>تکراری (یک متن به یک نفر)</small><b>{fa(repeated)}</b></div>
      </div>

      <div className="bh-seg bh-views" role="tablist" aria-label="نما">
        <button type="button" role="tab" aria-selected={view === 'messages'} className={view === 'messages' ? 'is-on' : ''} onClick={() => setView('messages')}><MessageSquareText size={14} /> پیام‌ها</button>
        <button type="button" role="tab" aria-selected={view === 'people'} className={view === 'people' ? 'is-on' : ''} onClick={() => setView('people')}><Users size={14} /> به تفکیک گیرنده</button>
      </div>

      {err && <p className="bh-err" role="alert">{err}</p>}
      {!err && !loading && !shown.length && <div className="bh-empty"><b>در این بازه پیامی ثبت نشده است</b><span>ثبت تاریخچه از زمان به‌روزرسانی ربات‌ها آغاز شده است؛ پیام‌های تازه همین‌جا می‌آیند.</span></div>}

      {view === 'messages' && shown.length > 0 && (
        <ul className="bh-list">
          {shown.map((r) => {
            const rep = repeats.get(`${r.bot}|${r.chat_id}|${r.preview ?? ''}`) ?? 1, isOpen = open === r.id
            return (
              <li key={r.id} className={r.ok ? '' : 'is-bad'}>
                <button type="button" className="bh-row" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : r.id)}>
                  <span className="bh-st" title={r.ok ? 'به بله رسید' : `ناموفق: ${r.error ?? ''}`}>{r.ok ? <CheckCircle2 size={15} /> : <AlertTriangle size={15} />}</span>
                  <span className="bh-main">
                    <b>{fa(r.recipient ?? `چت ${r.chat_id}`)}</b>
                    <small>{kindFa(r.kind)}{r.ref ? ` · ${r.ref}` : ''}</small>
                  </span>
                  <span className="bh-meta">
                    <em className={`bh-bot is-${r.bot}`}>{BOT_FA[r.bot]}</em>
                    {rep > 1 && <em className="bh-rep" title="این متن چند بار برای همین گیرنده فرستاده شده است"><Repeat2 size={12} /> {fa(rep)} بار</em>}
                    <time dateTime={r.sent_at}>{when(r.sent_at)}</time>
                  </span>
                  <ChevronDown size={15} className="bh-chev" aria-hidden />
                </button>
                {isOpen && <div className="bh-body">
                  {r.preview ? <pre>{r.preview}</pre> : <p className="bh-muted">متنی ثبت نشده است.</p>}
                  {!r.ok && r.error && <p className="bh-err">خطای بله: {r.error}</p>}
                  <p className="bh-muted">روش: {r.method} · شناسهٔ چت: {fa(r.chat_id)}</p>
                </div>}
              </li>
            )
          })}
        </ul>
      )}

      {view === 'people' && people.length > 0 && (
        <div className="bh-table-wrap">
          <table className="bh-table">
            <thead><tr><th>گیرنده</th><th>ربات</th><th>تعداد پیام</th><th>ناموفق</th><th>آخرین ارسال</th><th>موضوع‌ها</th></tr></thead>
            <tbody>{people.map(([k, p]) => (
              <tr key={k}>
                <td><b>{p.name}</b></td>
                <td>{[...p.bots].map((b) => BOT_FA[b]).join('، ')}</td>
                <td className="bh-num">{fa(p.n)}</td>
                <td className={`bh-num ${p.failed ? 'bh-bad-t' : ''}`}>{fa(p.failed)}</td>
                <td className="bh-num">{when(p.last)}</td>
                <td className="bh-kinds">{[...p.kinds].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([kk, n]) => `${kk} (${fa(n)})`).join('، ')}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}

      {more && view === 'messages' && <button type="button" className="bh-btn bh-more" disabled={loading} onClick={() => void load(true)}>پیام‌های قدیمی‌تر</button>}
    </section>
  )
}

/* its own look, from the app's shared tokens, so it sits the same in the office and in the missions module */
const CSS = `
.bh{display:grid;gap:.8rem;padding:1rem;border-radius:12px;border:1px solid var(--border-soft,rgba(148,163,184,.25));background:var(--bg-panel-solid);color:var(--text-primary);min-width:0}
.bh-head{display:flex;align-items:flex-start;justify-content:space-between;gap:.6rem;flex-wrap:wrap}
.bh-head>div{display:flex;flex-direction:column;gap:.2rem;min-width:0}.bh-head b{display:inline-flex;align-items:center;gap:.4rem;font-size:14px;font-weight:900}.bh-head small{font-size:12px;color:var(--text-muted);line-height:1.7}
.bh-btn{display:inline-flex;align-items:center;gap:.35rem;min-height:2.2rem;padding:0 .8rem;border-radius:8px;border:1px solid var(--border-soft,rgba(148,163,184,.3));background:transparent;color:var(--text-primary);font:inherit;font-size:12px;font-weight:800;cursor:pointer;transition:transform 160ms cubic-bezier(.23,1,.32,1),background-color 150ms ease}
.bh-btn:active:not(:disabled){transform:scale(.97)}.bh-btn:disabled{opacity:.5;cursor:default}
@media (hover:hover) and (pointer:fine){.bh-btn:hover:not(:disabled){background:color-mix(in srgb,var(--text-primary) 5%,transparent)}}
.bh-more{justify-self:center}
.bh-spin{animation:bh-spin .9s linear infinite}@keyframes bh-spin{to{transform:rotate(360deg)}}
.bh-tools{display:flex;flex-wrap:wrap;align-items:center;gap:.5rem}
.bh-seg{display:inline-flex;flex-wrap:wrap;gap:.15rem;padding:.2rem;border-radius:10px;border:1px solid var(--border-soft,rgba(148,163,184,.25));background:color-mix(in srgb,var(--text-primary) 3%,transparent)}
.bh-seg button{display:inline-flex;align-items:center;gap:.3rem;min-height:2rem;padding:0 .7rem;border-radius:7px;border:0;background:none;color:var(--text-muted);font:inherit;font-size:12px;font-weight:800;cursor:pointer;transition:background-color 150ms ease,color 150ms ease}
.bh-seg button.is-on{color:var(--text-primary);background:var(--bg-panel-solid);box-shadow:0 1px 2px rgb(2 6 23 / .15),0 0 0 1px var(--border-soft,rgba(148,163,184,.25))}
.bh-views{justify-self:start}
.bh-check{display:inline-flex;align-items:center;gap:.35rem;font-size:12px;color:var(--text-secondary);cursor:pointer}
.bh-search{flex:1 1 14rem;display:flex;align-items:center;gap:.4rem;min-height:2.3rem;padding:0 .65rem;border-radius:8px;border:1px solid var(--border-soft,rgba(148,163,184,.3));color:var(--text-muted)}
.bh-search input{flex:1;min-width:0;border:0;background:none;color:var(--text-primary);font:inherit;font-size:13px;outline:none}
.bh-search:focus-within{border-color:var(--color-brand-400,#38bdf8)}
.bh-stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));border:1px solid var(--border-soft,rgba(148,163,184,.25));border-radius:10px;overflow:hidden}
.bh-stats>div{display:flex;flex-direction:column;gap:.1rem;padding:.6rem .8rem;box-shadow:-1px 0 0 var(--border-soft,rgba(148,163,184,.25))}
.bh-stats small{font-size:11px;color:var(--text-muted);font-weight:700}.bh-stats b{font-size:1.35rem;font-weight:900;font-variant-numeric:tabular-nums}
.bh-stats .is-bad b{color:#ef4444}
@media (max-width:640px){.bh-stats{grid-template-columns:repeat(2,minmax(0,1fr))}}
.bh-list{list-style:none;margin:0;padding:0;display:grid;gap:.3rem}
.bh-list>li{border:1px solid var(--border-soft,rgba(148,163,184,.25));border-radius:8px;min-width:0}
.bh-list>li.is-bad{border-color:color-mix(in srgb,#ef4444 45%,transparent)}
.bh-row{width:100%;display:flex;align-items:center;gap:.6rem;padding:.55rem .7rem;border:0;background:none;color:inherit;font:inherit;text-align:right;cursor:pointer;border-radius:8px}
@media (hover:hover) and (pointer:fine){.bh-row:hover{background:color-mix(in srgb,var(--text-primary) 4%,transparent)}}
.bh-row:focus-visible{outline:2px solid var(--color-brand-400,#38bdf8);outline-offset:-2px}
.bh-st{flex:none;color:#22c55e;display:inline-grid}.is-bad .bh-st{color:#ef4444}
.bh-main{flex:1;min-width:0;display:flex;flex-direction:column;gap:.1rem}.bh-main b{font-size:13px}.bh-main small{font-size:11.5px;color:var(--text-muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.bh-meta{flex:none;display:flex;align-items:center;gap:.45rem;flex-wrap:wrap;justify-content:flex-end}
.bh-meta time{font-size:11.5px;color:var(--text-muted);font-variant-numeric:tabular-nums}
.bh-bot{font-style:normal;font-size:10.5px;font-weight:800;padding:.05rem .5rem;border-radius:99px}
.bh-bot.is-office{color:#7c6fe0;background:color-mix(in srgb,#7c6fe0 15%,transparent)}.bh-bot.is-missions{color:#0ea5e9;background:color-mix(in srgb,#0ea5e9 15%,transparent)}
.bh-rep{display:inline-flex;align-items:center;gap:.2rem;font-style:normal;font-size:10.5px;font-weight:800;color:#d97706;background:color-mix(in srgb,#f59e0b 15%,transparent);padding:.05rem .45rem;border-radius:99px}
.bh-chev{flex:none;color:var(--text-muted);transition:transform 200ms cubic-bezier(.23,1,.32,1)}.bh-row[aria-expanded="true"] .bh-chev{transform:rotate(180deg)}
.bh-body{padding:0 .8rem .7rem;display:grid;gap:.35rem}
.bh-body pre{margin:0;padding:.6rem .7rem;border-radius:8px;background:color-mix(in srgb,var(--text-primary) 4%,transparent);font:inherit;font-size:12.5px;line-height:1.9;white-space:pre-wrap;overflow-wrap:anywhere}
.bh-muted{margin:0;font-size:11px;color:var(--text-muted)}
.bh-err{margin:0;font-size:12px;color:#ef4444}
.bh-empty{display:grid;gap:.25rem;justify-items:center;padding:2rem 1rem;text-align:center;border:1px dashed var(--border-soft,rgba(148,163,184,.35));border-radius:10px}.bh-empty b{font-size:14px}.bh-empty span{font-size:12px;color:var(--text-muted)}
.bh-table-wrap{overflow-x:auto;border:1px solid var(--border-soft,rgba(148,163,184,.25));border-radius:10px}
.bh-table{width:100%;border-collapse:collapse;font-size:12.5px}
.bh-table th{text-align:right;font-size:11px;color:var(--text-muted);font-weight:800;padding:.55rem .7rem;border-bottom:1px solid var(--border-soft,rgba(148,163,184,.25));white-space:nowrap}
.bh-table td{padding:.55rem .7rem;border-bottom:1px solid color-mix(in srgb,var(--border-soft,rgba(148,163,184,.25)) 60%,transparent);vertical-align:top}
.bh-table tr:last-child td{border-bottom:0}.bh-num{font-variant-numeric:tabular-nums;white-space:nowrap}.bh-bad-t{color:#ef4444;font-weight:800}.bh-kinds{color:var(--text-secondary);font-size:11.5px;min-width:12rem}
@media (max-width:640px){.bh-row{flex-wrap:wrap}.bh-meta{width:100%;justify-content:flex-start;padding-inline-start:1.6rem}}
@media (prefers-reduced-motion:reduce){.bh-btn,.bh-chev,.bh-seg button{transition:none}}
`
