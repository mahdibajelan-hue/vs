import { useCallback, useEffect, useMemo, useState } from 'react'
import { Anchor, BadgeCheck, Ban, BookOpen, ExternalLink, FileArchive, FileSignature, Fingerprint, FolderArchive, Link2, Loader2, PackageCheck, RefreshCw, Scale, ScanSearch, ScrollText, Search, ShieldAlert, ShieldCheck, UserCheck, X } from 'lucide-react'
import { supabase } from '../../lib/supabaseClient'
import { formatJalaliFa } from '../../lib/jalali'
import { alertSet, dossier, proxyClaim, proxyState, sealedPdf, AUTH_FA, DOC_CLASS, DOC_STATUS, DOC_TYPE, EVENT_FA, anchor, anchorCheck, anchorSet, doubts, chainCheck, document as loadDoc, evidence, list, revoke, setAuthority, setEnrollment, shortHash, verifyUrl,
  type DocDetail, type DocStatus, type ListRow } from '../../lib/esign'
import { Guide } from './Guide'
import { Holders } from './Holders'
import { Lab } from './lab/Lab'
import { Sheets } from './Sheets'
import './esign.css'

const fa = (n: number | string) => String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d])
const when = (iso?: string | null) => (iso ? `${formatJalaliFa(iso.slice(0, 10))} ${new Date(iso).toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Tehran' })}` : '—')
const CLASSES = ['technical', 'financial', 'managerial', 'organizational'] as const
type Tab = 'docs' | 'sheets' | 'people' | 'trail' | 'lab' | 'guide'

/**
 * «مرکز اعتبار اسناد و امضای الکترونیکی» (system admin): the signed documents by state, each with its versions and
 * hashes, signers, signatures (how, when, from where) and its own audit trail, its evidence package and revocation;
 * who may sign what (activation, authority by class, suspension); the whole audit chain's check and its daily anchor.
 */
export function EsignCenter() {
  const [tab, setTab] = useState<Tab>('docs')
  return (
    <div className="esc" dir="rtl">
      <header className="esc-head">
        <div><h2><ShieldCheck size={20} aria-hidden /> مرکز اعتبار اسناد و امضای الکترونیکی</h2>
          <p>هر امضا به هش SHA-256 همان نسخهٔ سند بسته است؛ سوابق زنجیره‌ای‌اند و حذف یا ویرایش نمی‌شوند.</p></div>
        <nav className="esc-tabs" role="tablist">
          {([['docs', 'اسناد', ScrollText], ['sheets', 'شناسنامهٔ اصالت', FileSignature], ['people', 'اختیار امضا', UserCheck], ['trail', 'سوابق و زنجیره', Link2], ['lab', 'آزمایشگاه', ScanSearch], ['guide', 'راهنما', BookOpen]] as const).map(([k, l, I]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}><I size={15} aria-hidden /> {l}</button>
          ))}
        </nav>
      </header>
      {tab === 'docs' ? <Docs /> : tab === 'sheets' ? <Sheets /> : tab === 'people' ? <People /> : tab === 'lab' ? <Lab /> : tab === 'guide' ? <Guide /> : <Trail />}
    </div>
  )
}

function Docs() {
  const [rows, setRows] = useState<ListRow[] | null>(null)
  const [f, setF] = useState<DocStatus | 'all'>('all')
  const [q, setQ] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const [err, setErr] = useState('')
  const load = useCallback(() => { list().then(setRows).catch((e) => setErr(String(e.message ?? e))) }, [])
  useEffect(load, [load])
  const counts = useMemo(() => { const c: Record<string, number> = {}; for (const r of rows ?? []) c[r.status] = (c[r.status] ?? 0) + 1; return c }, [rows])
  const shown = (rows ?? []).filter((r) => (f === 'all' || r.status === f) && (!q.trim() || `${r.code} ${r.title} ${r.source_code ?? ''}`.includes(q.trim())))
  return (
    <section className="esc-body">
      <div className="esc-filters">
        <button type="button" className={f === 'all' ? 'on' : ''} onClick={() => setF('all')}>همه <small>{fa(rows?.length ?? 0)}</small></button>
        {(Object.keys(DOC_STATUS) as DocStatus[]).map((k) => (
          <button key={k} type="button" className={`${f === k ? 'on' : ''} is-${DOC_STATUS[k].tone}`} onClick={() => setF(k)}>{DOC_STATUS[k].fa} <small>{fa(counts[k] ?? 0)}</small></button>
        ))}
        <label className="esc-search"><Search size={14} aria-hidden /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="شناسه، عنوان یا شمارهٔ سند…" /></label>
      </div>
      {err && <p className="esv-err">{err}</p>}
      {!rows ? <p className="esc-wait"><Loader2 className="animate-spin" size={20} /></p> : !shown.length ? <p className="esc-empty">سندی با این شرط پیدا نشد. اسناد از لحظهٔ «ارسال برای رئیس جلسه» این‌جا ثبت می‌شوند.</p> : (
        <div className="esc-tablewrap"><table className="esc-table">
          <thead><tr><th>شناسه</th><th>سند</th><th>نوع</th><th>وضعیت</th><th>امضاها</th><th>آخرین رویداد</th></tr></thead>
          <tbody>{shown.map((r) => (
            <tr key={r.id} onClick={() => setOpen(r.id)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && setOpen(r.id)}>
              <td><code dir="ltr">{r.code}</code></td>
              <td><b>{r.title}</b>{r.source_code && <small> · {r.source_code}</small>}{r.pending_mine && <em className="esc-mine">امضای شما</em>}</td>
              <td>{DOC_TYPE[r.doc_type] ?? r.doc_type}<small> · {DOC_CLASS[r.doc_class]}</small></td>
              <td><em className={`esv-chip is-${DOC_STATUS[r.status].tone}`}>{DOC_STATUS[r.status].fa}</em></td>
              <td>{fa(r.signed)} از {fa(r.required)}<small> · نسخهٔ {fa(r.current_version)}</small></td>
              <td>{when(r.last_at ?? r.created_at)}</td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
      {open && <DocSheet id={open} onClose={() => setOpen(null)} onChanged={load} />}
    </section>
  )
}

function DocSheet({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const [d, setD] = useState<DocDetail | null>(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [rv, setRv] = useState<string | null>(null)
  const load = useCallback(() => { loadDoc(id).then(setD).catch((e) => setErr(String(e.message ?? e))) }, [id])
  useEffect(load, [load])
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k) }, [onClose])
  const pack = async () => {
    if (!d) return
    setBusy(true); setErr('')
    try {
      const p = await evidence(id)
      const blob = new Blob([JSON.stringify(p, null, 2)], { type: 'application/json' })
      const a = Object.assign(window.document.createElement('a'), { href: URL.createObjectURL(blob), download: `evidence-${d.document.code}.json` })
      a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000)
      printReport(d, p.seal, p.manifest)
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
  }
  /** a file the server makes: saved (ZIP) or opened (PDF) */
  const zip = async () => { if (!d) return; setBusy(true); setErr(''); try { const a = Object.assign(window.document.createElement('a'), { href: URL.createObjectURL(await dossier(id)), download: `dossier-${d.document.code}.zip` }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000) } catch (e) { setErr(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) } }
  const paper = async () => { const w = window.open('', '_blank'); setBusy(true); setErr(''); try { const u = await sealedPdf(id); if (w) w.location.href = u; load() } catch (e) { w?.close(); setErr(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) } }
  const signed = !!d && ['signed', 'superseded', 'revoked'].includes(d.document.status), strict = ['payment_statement', 'change_request', 'minutes', 'work_quantity', 'authenticity_sheet', 'design_freeze'].includes(d?.document.doc_type ?? '')
  const doRevoke = async () => {
    if (!d || !rv || rv.trim().length < 5) return
    if (!window.confirm(`سند ${d.document.code} ابطال شود؟ این کار برگشت ندارد و در سوابق می‌ماند.`)) return
    setBusy(true)
    try { await revoke(id, rv.trim()); setRv(null); load(); onChanged() } catch (e) { setErr(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
  }
  return (
    <div className="esc-sheet-back" onClick={onClose}>
      <aside className="esc-sheet" role="dialog" aria-modal="true" aria-label="جزئیات سند" onClick={(e) => e.stopPropagation()}>
        <header>
          <div><code dir="ltr">{d?.document.code ?? '…'}</code><h3>{d?.document.title ?? ''}</h3>
            {d && <span><em className={`esv-chip is-${DOC_STATUS[d.document.status].tone}`}>{DOC_STATUS[d.document.status].fa}</em> {DOC_TYPE[d.document.doc_type] ?? d.document.doc_type} · {DOC_CLASS[d.document.doc_class]}{d.document.source_code ? ` · ${d.document.source_code}` : ''}</span>}</div>
          <button type="button" className="esc-x" onClick={onClose} aria-label="بستن"><X size={18} /></button>
        </header>
        {err && <p className="esv-err">{err}</p>}
        {!d ? <p className="esc-wait"><Loader2 className="animate-spin" size={20} /></p> : <>
          <div className="esc-acts">
            <button type="button" className="esc-btn" disabled={busy} onClick={() => void pack()}>{busy ? <Loader2 size={15} className="animate-spin" /> : <PackageCheck size={15} aria-hidden />} بستهٔ اثبات امضا</button>
            {signed && strict && <button type="button" className="esc-btn is-ghost" disabled={busy} onClick={() => void paper()}><FileSignature size={15} aria-hidden /> فایل رسمی</button>}
            {signed && <button type="button" className="esc-btn is-ghost" disabled={busy} title="فایل، امضاها، سوابق و ابزار بررسی برای کارشناس بیرون از سامانه" onClick={() => void zip()}><FolderArchive size={15} aria-hidden /> پروندهٔ اختلاف (ZIP)</button>}
            <a className="esc-btn is-ghost" href={verifyUrl(d.document.code)} target="_blank" rel="noopener noreferrer"><ExternalLink size={15} aria-hidden /> صفحهٔ راستی‌آزمایی</a>
            {d.document.status !== 'revoked' && (rv === null
              ? <button type="button" className="esc-btn is-bad" onClick={() => setRv('')}><Ban size={15} aria-hidden /> ابطال سند</button>
              : <span className="esc-revoke"><input autoFocus value={rv} onChange={(e) => setRv(e.target.value)} placeholder="دلیل ابطال (در سوابق می‌ماند)" />
                  <button type="button" className="esc-btn is-bad" disabled={busy || rv.trim().length < 5} onClick={() => void doRevoke()}>ابطال</button>
                  <button type="button" className="esc-btn is-ghost" onClick={() => setRv(null)}>انصراف</button></span>)}
          </div>
          {d.document.status === 'revoked' && <p className="esv-err">ابطال: {when(d.document.revoked_at)} — {d.document.revoke_reason}</p>}
          {signed && strict && <Holders id={id} signed={d.document.status === 'signed'} />}
          {[...d.versions].reverse().map((v) => {
            const sigs = d.signatures.filter((g) => g.version_id === v.id)
            const pend = d.signers.filter((s) => s.version_id === v.id && !sigs.some((g) => (g.on_behalf_of ?? g.user_id) === s.user_id))
            return (
              <section key={v.id} className="esc-ver">
                <h4>نسخهٔ {fa(v.version)}{v.source_version && d.document.doc_type === 'minutes' ? <small> (نسخهٔ {fa(v.source_version)} صورت‌جلسه)</small> : null} <em className={`esv-chip is-${DOC_STATUS[v.status].tone}`}>{DOC_STATUS[v.status].fa}</em>
                  <em className={`esv-chip ${v.intact ? 'is-ok' : 'is-bad'}`}>{v.intact ? <><Fingerprint size={11} aria-hidden /> محتوا سالم</> : 'محتوا ناسازگار با هش'}</em></h4>
                <dl className="esv-hashes">
                  <div><dt>هش محتوا</dt><dd dir="ltr"><code>{v.content_sha256}</code></dd></div>
                  <div><dt>هش فایل نهایی</dt><dd dir="ltr">{v.pdf_sha256 ? <code>{v.pdf_sha256}</code> : <span className="esv-dim">—</span>}</dd></div>
                </dl>
                {v.close_note && <p className="esc-note">{v.close_note}</p>}
                <div className="esc-tablewrap"><table className="esc-table is-tight">
                  <thead><tr><th>امضاکننده</th><th>نقش</th><th>نتیجه</th><th>رضایت</th><th>امضا</th><th>احراز</th><th>نشانی / مرورگر</th></tr></thead>
                  <tbody>
                    {sigs.map((g) => (
                      <tr key={g.id}><td>{g.signer_name}<small>{g.signer_position ? ` — ${g.signer_position}` : ''}</small></td><td>{g.signer_role}</td>
                        <td className={g.decision === 'approve' ? 'esv-ok' : 'esv-bad'}>{g.decision === 'approve' ? 'تأیید' : 'مخالفت'}{g.note ? <small> — {g.note}</small> : null}</td>
                        <td>{when(g.consent_at)}</td><td>{when(g.signed_at)}</td><td>{AUTH_FA[g.auth_method] ?? g.auth_method}</td>
                        <td dir="ltr" title={g.user_agent ?? ''}><small>{g.ip ?? '—'}</small></td></tr>
                    ))}
                    {pend.map((s) => <tr key={s.user_id} className="esv-dim"><td>{s.name ?? '—'}</td><td>{s.role_title}</td><td colSpan={5}>{s.state === 'skipped' ? 'امضا نکرد' : 'در انتظار امضا'}</td></tr>)}
                  </tbody>
                </table></div>
              </section>
            )
          })}
          <section className="esc-ver">
            <h4>سوابق این سند <small>(هر ردیف به ردیف پیش از خود زنجیر شده است)</small></h4>
            <ol className="esc-trail">
              {d.events.map((e) => (
                <li key={e.id}><span className="esc-dot" aria-hidden /><div><b>{EVENT_FA[e.kind] ?? e.kind}</b><small>{e.actor_name ?? 'سامانه'}{e.actor_role ? ` (${e.actor_role})` : ''} · {when(e.at)}{e.ip ? ` · ${e.ip}` : ''}</small>
                  <code dir="ltr">#{e.id} {shortHash(e.hash)}</code></div></li>
              ))}
            </ol>
          </section>
        </>}
      </aside>
    </div>
  )
}

function People() {
  type P = { id: string; full_name: string | null; position_title: string | null }
  type E = { user_id: string; status: string; activated_at: string; reason: string | null }
  type A = { user_id: string; doc_class: string }
  const [ps, setPs] = useState<P[]>([])
  const [en, setEn] = useState<E[]>([])
  const [au, setAu] = useState<A[]>([])
  const [q, setQ] = useState('')
  const [err, setErr] = useState('')
  const [settings, setSettings] = useState<{ require_enrollment: boolean; consent_minutes: number } | null>(null)
  const load = useCallback(async () => {
    const [p, e, a, s] = await Promise.all([
      supabase.from('profiles').select('id, full_name, position_title').is('deleted_at', null).order('full_name'),
      supabase.from('esg_enrollment').select('user_id, status, activated_at, reason'),
      supabase.from('esg_authority').select('user_id, doc_class').is('revoked_at', null),
      supabase.from('esg_settings').select('require_enrollment, consent_minutes').eq('id', 1).maybeSingle(),
    ])
    setPs((p.data ?? []) as P[]); setEn((e.data ?? []) as E[]); setAu((a.data ?? []) as A[]); setSettings(s.data as typeof settings)
  }, [])
  useEffect(() => { void load() }, [load])
  const act = async (fn: () => Promise<unknown>) => { setErr(''); try { await fn(); await load() } catch (e) { setErr(e instanceof Error ? e.message : String(e)) } }
  const ask = (t: string) => window.prompt(t)?.trim() ?? ''
  const shown = ps.filter((p) => !q.trim() || `${p.full_name ?? ''} ${p.position_title ?? ''}`.includes(q.trim()))
  const ST: Record<string, [string, string]> = { active: ['فعال', 'ok'], suspended: ['تعلیق', 'wait'], revoked: ['ابطال', 'bad'] }
  return (
    <section className="esc-body">
      {settings && (
        <div className="esc-settings">
          <label><input type="checkbox" checked={settings.require_enrollment} onChange={(e) => void act(async () => { const { error } = await supabase.from('esg_settings').update({ require_enrollment: e.target.checked, updated_at: new Date().toISOString() }).eq('id', 1); if (error) throw error })} />
            <span>هر امضایی نیاز به «فعال‌سازی امضای الکترونیکی» توسط خود فرد داشته باشد <small>(برای اسناد مالی همیشه لازم است)</small></span></label>
          <p className="esc-note"><Scale size={13} aria-hidden /> اسناد مالی علاوه بر فعال‌سازی، اختیار صریح «مالی» و مرحلهٔ دوم احراز هویت را همیشه لازم دارند.</p>
        </div>
      )}
      <Proxy />
      <label className="esc-search"><Search size={14} aria-hidden /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="جستجوی نام یا سمت…" /></label>
      {err && <p className="esv-err">{err}</p>}
      <div className="esc-tablewrap"><table className="esc-table">
        <thead><tr><th>نام</th><th>امضای الکترونیکی</th>{CLASSES.map((c) => <th key={c}>{DOC_CLASS[c]}</th>)}<th /></tr></thead>
        <tbody>{shown.map((p) => {
          const e = en.find((x) => x.user_id === p.id)
          return (
            <tr key={p.id}>
              <td><b>{p.full_name ?? '—'}</b>{p.position_title && <small> · {p.position_title}</small>}</td>
              <td>{e ? <em className={`esv-chip is-${ST[e.status]?.[1]}`}>{ST[e.status]?.[0]}</em> : <span className="esv-dim">فعال نشده</span>}{e?.reason && <small title={e.reason}> · {e.reason.slice(0, 24)}</small>}</td>
              {CLASSES.map((c) => {
                const has = au.some((a) => a.user_id === p.id && a.doc_class === c)
                return <td key={c}><input type="checkbox" className="esc-check" checked={has} aria-label={`اختیار امضای اسناد ${DOC_CLASS[c]} برای ${p.full_name ?? ''}`}
                  onChange={() => { const n = ask(has ? `دلیل سلب اختیار «${DOC_CLASS[c]}»:` : `شمارهٔ ابلاغ یا توضیح اعطای اختیار «${DOC_CLASS[c]}»:`); if (n.length >= 3) void act(() => setAuthority(p.id, c, !has, n)) }} /></td>
              })}
              <td className="esc-rowacts">
                {e?.status === 'active' && <button type="button" onClick={() => { const r = ask('دلیل تعلیق امضا:'); if (r.length >= 3) void act(() => setEnrollment(p.id, 'suspended', r)) }}>تعلیق</button>}
                {e && e.status !== 'revoked' && <button type="button" className="is-bad" onClick={() => { const r = ask('دلیل ابطال امضا:'); if (r.length >= 3) void act(() => setEnrollment(p.id, 'revoked', r)) }}>ابطال</button>}
                {e && e.status !== 'active' && <button type="button" onClick={() => { const r = ask('دلیل فعال‌سازی دوباره:'); if (r.length >= 3) void act(() => setEnrollment(p.id, 'active', r)) }}>فعال‌سازی دوباره</button>}
              </td>
            </tr>
          )
        })}</tbody>
      </table></div>
    </section>
  )
}

/** who may sign in the place of others: one person for good, shown so that nobody has to guess */
function Proxy() {
  const [p, setP] = useState<Awaited<ReturnType<typeof proxyState>> | null>(null), [err, setErr] = useState('')
  const load = useCallback(() => { proxyState().then(setP).catch(() => setP(null)) }, [])
  useEffect(load, [load])
  if (!p) return null
  return <div className="esc-settings"><b>امضا به نیابت از دیگران</b><p className="esc-note">{p.name ? `فقط ${p.name}. این اختیار به کس دیگری داده نمی‌شود و هر امضا با عبارت «به نیابت از …» ثبت و چاپ می‌شود.` : 'هنوز برای کسی ثبت نشده است. فقط مجری طرحی که مدیر سامانه هم هست می‌تواند آن را به نام خود ثبت کند.'}</p>
    {p.can_claim && <button type="button" className="esc-btn is-ghost" onClick={() => { if (window.confirm('این اختیار برای همیشه به نام شما ثبت می‌شود. ادامه می‌دهید؟')) proxyClaim().then(load, (e: Error) => setErr(e.message)) }}>ثبت به نام من</button>}{err && <p className="esv-err">{err}</p>}</div>
}

function Trail() {
  type Ev = DocDetail['events'][number] & { document_id: string | null }
  const [ev, setEv] = useState<Ev[] | null>(null)
  const [chk, setChk] = useState<Awaited<ReturnType<typeof chainCheck>> | null>(null)
  const [anc, setAnc] = useState<Awaited<ReturnType<typeof anchor>>>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const load = useCallback(() => {
    void supabase.from('esg_events').select('id, at, document_id, version_id, user_id, actor_name, actor_role, kind, detail, ip, user_agent, prev_hash, hash').order('id', { ascending: false }).limit(300)
      .then(({ data, error }) => { if (error) setErr(error.message); else setEv((data ?? []) as Ev[]) })
  }, [])
  useEffect(load, [load])
  const run = async <T,>(fn: () => Promise<T>, set: (v: T) => void) => { setBusy(true); setErr(''); try { set(await fn()) } catch (e) { setErr(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) } }
  return (
    <section className="esc-body">
      <div className="esc-chain">
        <button type="button" className="esc-btn" disabled={busy} onClick={() => void run(chainCheck, setChk)}><RefreshCw size={15} aria-hidden /> بررسی کامل زنجیرهٔ سوابق</button>
        <button type="button" className="esc-btn is-ghost" disabled={busy} onClick={() => void run(anchor, setAnc)}><Anchor size={15} aria-hidden /> ثبت لنگر امروز</button>
        {chk && <p className={`esv-result ${chk.ok ? 'is-ok' : 'is-bad'}`} role="status">{chk.ok ? <BadgeCheck size={18} aria-hidden /> : <ShieldAlert size={18} aria-hidden />}
          <span><b>{chk.ok ? `زنجیره سالم است (${fa(chk.checked)} رویداد)` : `زنجیره در رویداد #${fa(chk.broken_at ?? 0)} شکسته است (${chk.why === 'link' ? 'حذف یا جابه‌جایی' : 'تغییر محتوا'})`}</b>
            {chk.head && <small dir="ltr">head {chk.head}</small>}</span></p>}
        {anc && <p className="esv-result is-ok"><FileArchive size={18} aria-hidden /><span><b>لنگر: رویداد #{fa(anc.last_event_id)} · {when(anc.at)}</b><small dir="ltr" className="select-all">{anc.head}</small>
          <small>این هش را بیرون از سامانه نگه دارید (چاپ، پیام به مجری طرح، بایگانی)؛ اگر روزی سوابق پیش از آن تغییر کند، با این هش جور نمی‌شود.</small></span></p>}
      </div>
      {err && <p className="esv-err">{err}</p>}
      <Outside />
      {!ev ? <p className="esc-wait"><Loader2 className="animate-spin" size={20} /></p> : (
        <div className="esc-tablewrap"><table className="esc-table is-tight">
          <thead><tr><th>#</th><th>زمان</th><th>رویداد</th><th>کاربر</th><th>نشانی</th><th>هش</th></tr></thead>
          <tbody>{ev.map((e) => (
            <tr key={e.id}><td>{fa(e.id)}</td><td>{when(e.at)}</td><td>{EVENT_FA[e.kind] ?? e.kind}</td><td>{e.actor_name ?? 'سامانه'}</td><td dir="ltr"><small>{e.ip ?? '—'}</small></td><td dir="ltr"><code>{shortHash(e.hash)}</code></td></tr>
          ))}</tbody>
        </table></div>
      )}
    </section>
  )
}

/** what leaves the system every evening and what comes back to it: the anchor's readers, a hash kept outside, doubtful checks */
function Outside() {
  const [people, setPeople] = useState<{ id: string; name: string }[] | null>(null), [to, setTo] = useState<string[]>([]), [al, setAl] = useState<string[]>([]), [msg, setMsg] = useState('')
  const [hash, setHash] = useState(''), [found, setFound] = useState<Awaited<ReturnType<typeof anchorCheck>> | null>(null), [bad, setBad] = useState<Awaited<ReturnType<typeof doubts>>>([])
  useEffect(() => {
    void Promise.all([supabase.from('ms_bale_links').select('user_id').limit(1000), supabase.from('profiles').select('id,full_name,email').order('full_name'), supabase.from('esg_settings').select('anchor_to, alert_to').eq('id', 1).maybeSingle(), doubts().catch(() => [])]).then(([l, p, s, d]) => {
      const linked = new Set(((l.data ?? []) as { user_id: string }[]).map((x) => x.user_id))
      setPeople(((p.data ?? []) as { id: string; full_name: string | null; email: string | null }[]).filter((x) => !linked.size || linked.has(x.id)).map((x) => ({ id: x.id, name: x.full_name || x.email || 'کاربر' }))); setTo((s.data as { anchor_to?: string[] } | null)?.anchor_to ?? []); setAl((s.data as { alert_to?: string[] } | null)?.alert_to ?? []); setBad(d)
    })
  }, [])
  const keep = async (next: string[], was: string[], put: (x: string[]) => void, send: (x: string[]) => Promise<void>) => { put(next); setMsg(''); try { await send(next); setMsg('ذخیره شد.') } catch (e) { put(was); setMsg(e instanceof Error ? e.message : String(e)) } }
  const save = (next: string[]) => keep(next, to, setTo, anchorSet), alarm = (next: string[]) => keep(next, al, setAl, alertSet)
  const pick = (list: string[], put: (x: string[]) => Promise<void>) => <><div className="esc-tags">{list.map((id) => <span key={id}>{name(id)}<button type="button" aria-label={`حذف ${name(id)}`} onClick={() => void put(list.filter((x) => x !== id))}><X size={13} /></button></span>)}{!list.length && <em>هنوز کسی انتخاب نشده است.</em>}</div>
    <select value="" aria-label="افزودن گیرنده" disabled={!people} onChange={(e) => e.target.value && void put([...list, e.target.value])}><option value="">افزودن گیرنده…</option>{people?.filter((x) => !list.includes(x.id)).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></>
  const name = (id: string) => people?.find((x) => x.id === id)?.name ?? '…'
  return (
    <div className="esc-out">
      <section><h3>گیرندگان هش روزانه</h3><p>هر شب ساعت ۲۰:۳۰ هش همهٔ سوابق با ربات بله برای این افراد فرستاده می‌شود تا تغییر پنهانی سوابق بعداً آشکار شود. دست‌کم سه نفر از سه واحد انتخاب کنید.</p>
        {pick(to, save)}{msg && <small role="status">{msg}</small>}</section>
      <section><h3>گیرندگان هشدار جعل</h3><p>اگر QR ساختگی خوانده شود یا یک سند در ۲۴ ساعت سه بار بررسی ناموفق داشته باشد، ربات بله همان موقع به این افراد خبر می‌دهد.</p>{pick(al, alarm)}</section>
      <section><h3>بررسی هش نگهداری‌شده</h3><p>هشی را که قبلاً دریافت شده وارد کنید. اگر در زنجیرهٔ امروز نباشد، سوابق پس از آن روز تغییر کرده است.</p>
        <form onSubmit={(e) => { e.preventDefault(); void anchorCheck(hash).then(setFound, (x) => setMsg(String(x))) }}><input dir="ltr" value={hash} aria-label="هش نگهداری‌شده" onChange={(e) => { setHash(e.target.value); setFound(null) }} /><button type="submit" className="esc-btn is-ghost" disabled={hash.trim().length < 64}>بررسی</button></form>
        {found && <p className={found.found ? 'esv-ok' : 'esv-bad'} role="status">{found.found ? `این هش در رویداد #${fa(found.event ?? 0)} (${when(found.at)}) هست.` : 'این هش در زنجیره نیست.'}</p>}</section>
      {bad.length > 0 && <section><h3>بررسی‌های ناموفق ۳۰ روز اخیر</h3><ul>{bad.slice(0, 12).map((x) => <li key={x.code}><code dir="ltr">{x.code}</code> {x.title ?? 'شناسهٔ ناشناخته'} — {fa(x.n)} بار، {fa(x.people)} نشانی، آخرین {when(x.last)}</li>)}</ul></section>}
    </div>
  )
}

/** the printable report of the evidence package (Save as PDF from the print window) */
function printReport(d: DocDetail, seal: { alg: string; public_key: string; signature: string } | null, manifest: Record<string, unknown>) {
  const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))
  const rows = (cells: unknown[]) => `<tr>${cells.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`
  const chain = manifest.chain_check as { ok?: boolean; checked?: number; head?: string } | undefined
  const html = `<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>بستهٔ اثبات امضا ${esc(d.document.code)}</title>
<style>body{font-family:Vazirmatn,Tahoma,sans-serif;font-size:11.5px;color:#111;margin:24px}h1{font-size:17px;margin:0 0 4px}h2{font-size:13px;margin:18px 0 6px;border-bottom:1px solid #999;padding-bottom:3px}
table{width:100%;border-collapse:collapse}td,th{border:1px solid #bbb;padding:4px 6px;text-align:right;vertical-align:top}th{background:#f1f1f1}code,.m{font-family:ui-monospace,monospace;font-size:10.5px;direction:ltr;unicode-bidi:embed;word-break:break-all}
.ok{color:#15803d;font-weight:700}.bad{color:#b91c1c;font-weight:700}.note{color:#444;font-size:10.5px;line-height:1.8}</style></head><body>
<h1>بستهٔ اثبات امضای الکترونیکی — سند ${esc(d.document.code)}</h1>
<div>${esc(d.document.title)} · ${esc(DOC_TYPE[d.document.doc_type] ?? d.document.doc_type)} · وضعیت: ${esc(DOC_STATUS[d.document.status].fa)} · صدور گزارش: ${esc(when(new Date().toISOString()))}</div>
<div>راستی‌آزمایی: <span class="m">${esc(verifyUrl(d.document.code))}</span></div>
${d.versions.map((v) => `<h2>نسخهٔ ${esc(v.version)} — ${esc(DOC_STATUS[v.status].fa)} — <span class="${v.intact ? 'ok' : 'bad'}">${v.intact ? 'محتوا سالم' : 'محتوا ناسازگار'}</span></h2>
<table><tr><th>هش محتوا (SHA-256)</th><td class="m">${esc(v.content_sha256)}</td></tr><tr><th>هش فایل نهایی</th><td class="m">${esc(v.pdf_sha256 ?? '—')}</td></tr>
<tr><th>باز شدن / بسته شدن</th><td>${esc(when(v.opened_at))} — ${esc(when(v.closed_at))}</td></tr></table>
<table style="margin-top:6px"><tr><th>امضاکننده</th><th>سمت</th><th>نقش</th><th>نتیجه</th><th>رضایت</th><th>امضا</th><th>احراز هویت</th><th>نشانی IP</th><th>مُهر امضا</th></tr>
${d.signatures.filter((g) => g.version_id === v.id).map((g) => rows([g.signer_name, g.signer_position, g.signer_role, g.decision === 'approve' ? 'تأیید' : 'مخالفت', when(g.consent_at), when(g.signed_at), AUTH_FA[g.auth_method] ?? g.auth_method, g.ip ?? '—', shortHash(g.seal)])).join('')}</table>`).join('')}
<h2>سوابق سند (زنجیرهٔ هش)</h2><table><tr><th>#</th><th>زمان</th><th>رویداد</th><th>کاربر</th><th>IP</th><th>هش قبلی</th><th>هش</th></tr>
${d.events.map((e) => rows([e.id, when(e.at), EVENT_FA[e.kind] ?? e.kind, e.actor_name ?? 'سامانه', e.ip ?? '—', shortHash(e.prev_hash), shortHash(e.hash)])).join('')}</table>
<h2>تمامیت کل زنجیرهٔ سوابق</h2><div class="${chain?.ok ? 'ok' : 'bad'}">${chain?.ok ? `سالم — ${esc(chain?.checked)} رویداد` : 'ناسالم'}</div><div class="m">head ${esc(chain?.head ?? '')}</div>
<h2>مُهر سامانه</h2>${seal ? `<table><tr><th>الگوریتم</th><td>${esc(seal.alg)}</td></tr><tr><th>کلید عمومی</th><td class="m">${esc(seal.public_key)}</td></tr><tr><th>امضای بسته</th><td class="m">${esc(seal.signature)}</td></tr></table>
<p class="note">فایل JSON همین بسته در صفحهٔ راستی‌آزمایی (بخش «بررسی بستهٔ اثبات امضا») یا با هر ابزار Ed25519 روی JSON کانونی (کلیدهای مرتب، بی‌فاصله) قابل بررسی است.</p>` : '<p class="note">کلید مُهر سامانه (ESIGN_SEAL_KEY) روی سرور تنظیم نشده است؛ بسته بدون مُهر صادر شد.</p>'}
<p class="note">این گزارش آنچه سامانهٔ فرین ثبت کرده است را نشان می‌دهد: هر امضا پس از رضایت صریح امضاکننده به هش همان نسخه، با مرحلهٔ دوم احراز هویت (در صورت فعال بودن) و به ترتیب گردش کار ثبت شده و سوابق به‌صورت زنجیرهٔ هش، بدون امکان ویرایش یا حذف از راه سامانه، نگهداری می‌شوند. این گزارش جایگزین گواهی «امضای الکترونیکی مطمئن» صادرشده توسط مراکز صدور گواهی مجاز نیست.</p>
<script>window.onload=()=>setTimeout(()=>print(),300)</script></body></html>`
  const w = window.open('', '_blank')
  if (w) { w.document.write(html); w.document.close() }
}
