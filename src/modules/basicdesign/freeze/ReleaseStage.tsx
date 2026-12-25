import { useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, Ban, BookMarked, FileArchive, Loader2, PackageCheck, PackagePlus, RefreshCw, ShieldCheck, Stamp } from 'lucide-react'
import { LetterField, LetterNo } from '../../correspondence/components/LetterField'
import { fileStepPaper } from '../../correspondence/lib/stepPaper'
import { useKnownLetters } from '../../correspondence/lib/useKnownLetters'
import { useMasterDataStore } from '../../masterdata/store/useMasterDataStore'
import { verifyUrl } from '../../../lib/esign'
import { tehranDateTime } from '../../../lib/today'
import { fa } from '../../execution/components/common'
import { jalaliText } from '../../execution/lib/periods'
import type { EngDocRow } from '../../execution/epcTypes'
import { Section } from '../../finance/components/fn'
import { useStamps } from '../stamp/stampStore'
import { Dlg, DocPick, Dot, refuse } from './bits'
import { currentFreeze, type FreezeData } from './freezeCore'
import { COPY_COLOR, COPY_FA, KIND_FA, sizeFa, staleOf, tehranDay, type Release, type ReleaseKind } from './releaseCore'
import { useFreezeStore } from './useFreezeStore'
import { isDetail } from '../words'

type P = { projectId: string; data: FreezeData; docs: EngDocRow[]; byId: Map<string, EngDocRow> }
/** the way out: the stamped copies of the certificate, in numbered packages, and who holds what */
export function ReleaseStage(p: P) {
  const { data, projectId, docs } = p, now = currentFreeze(data.freezes), list = data.releases ?? [], copies = useMemo(() => new Map((data.copies ?? []).map((c) => [c.doc, c])), [data.copies]), [make, setMake] = useState<Release | 'new' | null>(null)
  // the stamping dialog reads the register again; the copies of the certificate follow
  const seen = useRef(docs), load = useFreezeStore((s) => s.load); useEffect(() => { if (seen.current !== docs) { seen.current = docs; void load(projectId) } }, [docs, load, projectId])
  if (!now) return <Section title="تحویل مدارک مهرشده" hint="بستهٔ مدارک برای پیوست قرارداد، مشاور نظارت و دیگر گیرندگان"><p className="bd-wl-none">پس از صدور گواهی تثبیت و درج مهر، بستهٔ مدارک از اینجا تهیه می‌شود.</p></Section>
  const bare = now.docs.filter((d) => !copies.has(d.doc_id)), ready = now.docs.length - bare.length, size = [...copies.values()].reduce((s, c) => s + Number(c.size), 0)
  return (
    <>
      <Section title="مدارک آمادهٔ خروج" hint={`گواهی ${now.code}`} action={data.head && <button type="button" className="im-btn im-btn-primary im-btn-sm" disabled={!ready} onClick={() => setMake('new')}><PackagePlus size={14} /> بستهٔ تازه</button>}>
        <p className="fz-src" style={{ fontSize: 13 }}><b>{fa(ready)}</b> مدرک از {fa(now.docs.length)} مدرک گواهی نسخهٔ مهرشده دارد{size > 0 && `، در مجموع ${sizeFa(size)}`}.</p>
        {bare.length > 0 && <div className="bd-note" role="note"><p style={{ margin: 0 }}>{fa(bare.length)} مدرک هنوز مهر ندارد و خارج نمی‌شود: {bare.slice(0, 6).map((d, i) => <span key={d.doc_id}>{i > 0 && '، '}<bdi dir="ltr">{d.doc_no}</bdi></span>)}{bare.length > 6 && ` و ${fa(bare.length - 6)} مدرک دیگر`}</p>{data.head && <button type="button" className="im-btn im-btn-sm" style={{ marginTop: 8 }} onClick={() => useStamps.getState().show(bare.map((d) => d.doc_id))}><Stamp size={13} /> درج مهر روی این مدارک</button>}</div>}
      </Section>
      <Section title="بسته‌های تحویل‌شده" hint="برای هر گیرنده ثبت می‌شود کدام ویرایش از کدام مدرک را دارد.">
        {!list.length ? <p className="bd-wl-none">هنوز بسته‌ای تهیه نشده است.</p> : <div className="fz-chs">{list.map((r) => <Row key={r.id} r={r} all={list} head={data.head} copies={copies} onNext={() => setMake(r)} />)}</div>}
      </Section>
      {make && <NewRelease {...p} held={new Set(copies.keys())} from={make === 'new' ? null : make} onClose={() => setMake(null)} />}
    </>)
}
function Row({ r, all, head, copies, onNext }: { r: Release; all: Release[]; head: boolean; copies: Map<string, unknown>; onNext: () => void }) {
  const [busy, setBusy] = useState<{ k: string; n: number; all: number } | null>(null), [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null), [kill, setKill] = useState(false), run = useFreezeStore((s) => s.run)
  const stale = staleOf(r), coming = r.docs.filter((d) => d.state === 'review').length, live = r.status === 'issued', got = r.log.filter((l) => l.act === 'download'), last = got[got.length - 1], old = r.replaces ? all.find((x) => x.id === r.replaces) : null, can = stale.some((d) => copies.has(d.doc))
  const take = async (k: 'zip' | 'pdf') => {
    setMsg(null); setBusy({ k, n: 0, all: r.docs.length })
    try { const b = await import('./releaseBuild'), note = await (k === 'zip' ? b.packageZip : b.packageOne)(r, (n, t) => setBusy({ k, n, all: t })); setMsg(note ? { ok: false, t: note } : { ok: true, t: 'فایل آماده و دریافت شد.' }) } catch (e) { setMsg({ ok: false, t: e instanceof Error ? e.message : String(e) }) }
    setBusy(null); const p = useFreezeStore.getState().projectId; if (p) void useFreezeStore.getState().load(p)
  }
  const btn = (k: 'zip' | 'pdf', label: string, I: typeof FileArchive, title: string) => <button type="button" title={title} className={`im-btn im-btn-sm${k === 'zip' ? ' im-btn-primary' : ''}`} disabled={!!busy} onClick={() => void take(k)}>{busy?.k === k ? <Loader2 size={13} className="animate-spin" /> : <I size={13} />} {busy?.k === k ? `${fa(busy.n)} از ${fa(busy.all)}` : label}</button>
  return (
    <article className="fz-ch"><header><div><h3>{r.recipient}</h3><p><bdi dir="ltr">{r.code}</bdi> · {KIND_FA[r.kind].name}{r.subject && `، ${r.subject}`} · {fa(r.docs.length)} مدرک، {sizeFa(Number(r.size))} · {jalaliText(tehranDay(r.created_at))}{r.created_name && ` · ${r.created_name}`}{r.letter_no && <> · نامهٔ <LetterNo projectId={useFreezeStore.getState().projectId} no={r.letter_no} />{r.letter_date && ` مورخ ${jalaliText(r.letter_date)}`}</>}</p></div>
      <Dot c={!live ? '#94a3b8' : stale.length ? '#dc2626' : coming ? '#d97706' : '#16a34a'}>{!live ? 'باطل‌شده' : stale.length ? `${fa(stale.length)} مدرک قدیمی نزد گیرنده` : coming ? `${fa(coming)} مدرک در حال بازنگری` : 'به‌روز'}</Dot></header>
      {!live && <p className="fz-src">دلیل ابطال: {r.reason}</p>}
      {live && stale.length > 0 && <div className="bd-note is-bad"><p style={{ margin: 0 }}><AlertTriangle size={13} aria-hidden style={{ display: 'inline', verticalAlign: -2 }} /> گیرنده باید این مدارک را کنار بگذارد: {stale.slice(0, 6).map((d, i) => <span key={d.doc}>{i > 0 && '، '}<bdi dir="ltr">{d.no} Rev {d.rev}</bdi></span>)}{stale.length > 6 && ` و ${fa(stale.length - 6)} مدرک دیگر`}</p>{head && <button type="button" className="im-btn im-btn-sm" style={{ marginTop: 8 }} disabled={!can} title={can ? undefined : 'ویرایش تازه هنوز در گواهی تثبیت یا مهرشده نیست'} onClick={onNext}><RefreshCw size={13} /> بستهٔ جایگزین برای همین گیرنده</button>}</div>}
      {old && <p className="fz-src">در ادامهٔ بستهٔ <bdi dir="ltr">{old.code}</bdi></p>}
      <details className="bd-more"><summary>مدارک بسته</summary><div className="bd-wl"><div className="bd-wl-wrap" style={{ maxHeight: 260 }}><table className="bd-wl-t"><thead><tr><th>شماره</th><th className="w">عنوان</th><th>Rev</th><th>وضعیت امروز</th></tr></thead><tbody>{r.docs.map((d) => <tr key={d.doc}><td className="code" dir="ltr">{d.no}</td><td className="w" title={d.title}>{d.title}</td><td>{d.rev}</td><td><Dot c={d.sent ? '#64748b' : COPY_COLOR[d.state]}>{d.sent ? 'ویرایش تازه تحویل شد' : COPY_FA[d.state]}</Dot></td></tr>)}</tbody></table></div></div></details>
      {live && <div className="bd-row">{btn('zip', 'دریافت ZIP', FileArchive, 'فایل‌های اصلی مهرشده، فهرست، گواهی تثبیت و اثر انگشت فایل‌ها')}{btn('pdf', 'یک PDF برای چاپ و پیوست', BookMarked, 'همهٔ مدارک پشت سر هم با فهرست و شمارهٔ صفحه')}
        <a className="im-btn im-btn-sm" href={verifyUrl(r.check_code)} target="_blank" rel="noreferrer"><ShieldCheck size={13} /> صفحهٔ راستی‌آزمایی</a>
        {head && <button type="button" className="im-btn im-btn-sm" disabled={!!busy} onClick={() => setKill(true)}><Ban size={13} /> ابطال</button>}
        <span className="im-helper" style={{ margin: 0 }}>{last ? `آخرین دریافت: ${last.name}، ${tehranDateTime(last.at)}${got.length > 1 ? ` (${fa(got.length)} بار)` : ''}` : 'هنوز دریافت نشده است.'}</span></div>}
      {msg && <p className={msg.ok ? 'im-helper' : 'ex-bad'} role="status" style={{ margin: 0 }}>{msg.t}</p>}
      {kill && <Void r={r} onClose={() => setKill(false)} go={async (t) => refuse(await run('ex_bd_release_void', { p_id: r.id, p_reason: t }))} />}
    </article>)
}
function Void({ r, go, onClose }: { r: Release; go: (t: string) => Promise<string | null>; onClose: () => void }) {
  const [t, setT] = useState('')
  return <Dlg title="ابطال بستهٔ مدارک" sub={<>بستهٔ <bdi dir="ltr">{r.code}</bdi> برای {r.recipient}. رمزینهٔ آن از این پس «باطل» نشان می‌دهد. مهر خود مدارک معتبر می‌ماند.</>} danger action="ابطال بسته" disabled={t.trim().length < 5} onClose={onClose} onSubmit={() => go(t)}><label className="ex-lab">دلیل<textarea dir="auto" rows={2} autoFocus className="fz-text" value={t} onChange={(e) => setT(e.target.value)} /></label></Dlg>
}
function NewRelease({ projectId, data, docs, held, from, onClose }: P & { held: Set<string>; from: Release | null; onClose: () => void }) {
  const now = currentFreeze(data.freezes)!, copies = useMemo(() => new Map((data.copies ?? []).map((c) => [c.doc, c])), [data.copies]), revs = useMemo(() => new Map(now.docs.map((d) => [d.doc_id, d.rev])), [now]), open = docs.filter((d) => held.has(d.id)), run = useFreezeStore((s) => s.run)
  const [kind, setKind] = useState<ReleaseKind>(from?.kind ?? 'contract'), [who, setWho] = useState(from?.recipient ?? ''), [subject, setSubject] = useState(from?.subject ?? ''), [no, setNo] = useState(''), [mode, setMode] = useState<'none' | 'auto' | 'old'>('none'), { sign } = useKnownLetters(projectId), [note, setNote] = useState('')
  const [sel, setSel] = useState<Set<string>>(() => new Set(from ? staleOf(from).filter((d) => held.has(d.doc)).map((d) => d.doc) : open.map((d) => d.id))), size = [...sel].reduce((s, i) => s + Number(copies.get(i)?.size ?? 0), 0), moving = [...sel].filter((i) => copies.get(i)?.cr).length
  return (
    <Dlg wide title={from ? 'بستهٔ جایگزین' : 'بستهٔ تازهٔ مدارک مهرشده'} sub={from ? <>ویرایش‌های تازه برای گیرندهٔ بستهٔ <bdi dir="ltr">{from.code}</bdi></> : `از گواهی ${now.code}`} action={<><PackageCheck size={13} /> ثبت بسته</>} note={`${fa(sel.size)} مدرک، ${sizeFa(size)}. پس از ثبت، فایل را دریافت می‌کنید.`} disabled={who.trim().length < 2 || !sel.size || (mode === 'old' && !no.trim())} onClose={onClose}
      onSubmit={async () => {
        const r = await run('ex_bd_release_open', { p_project: projectId, p: { kind, recipient: who, subject, letter_no: mode === 'auto' ? 'auto' : mode === 'old' ? no.trim() : '', letter_date: '', note, docs: [...sel], replaces: from?.id ?? '' } })
        if ('error' in r) return r.error
        // a missing paper can be made again from the letter itself, in the correspondence
        if (mode === 'auto') await fileStepPaper(`${isDetail() ? 'dd' : 'bd'}_release`, String(r.data), useMasterDataStore.getState().projects.find((x) => x.id === projectId)?.officialName ?? '')
        return null
      }}>
      <div className="bd-row"><label className="ex-lab" style={{ flex: '0 1 170px' }}>بابت<select value={kind} onChange={(e) => setKind(e.target.value as ReleaseKind)}>{(Object.keys(KIND_FA) as ReleaseKind[]).map((k) => <option key={k} value={k}>{KIND_FA[k].name}</option>)}</select></label>
        <label className="ex-lab" style={{ flex: '1 1 240px' }}>گیرنده<input dir="auto" autoFocus={!from} value={who} placeholder={KIND_FA[kind].ask} onChange={(e) => setWho(e.target.value)} /></label>
        <label className="ex-lab" style={{ flex: '1 1 200px' }}>موضوع یا شمارهٔ قرارداد (اختیاری)<input dir="auto" value={subject} onChange={(e) => setSubject(e.target.value)} /></label></div>
      <div className="bd-row"><label className="ex-lab" style={{ flex: '1 1 200px' }}>نامهٔ ارسال<select value={mode} onChange={(e) => setMode(e.target.value as typeof mode)}><option value="none">بدون نامه</option>{sign && <option value="auto">نامهٔ تازه با شماره و امضای من</option>}<option value="old">نامه‌ای که در مکاتبات صادر شده</option></select></label>{mode === 'old' && <label className="ex-lab" style={{ flex: '1 1 160px' }}>شمارهٔ نامه<LetterField projectId={projectId} dir="out" value={no} onChange={setNo} /></label>}<label className="ex-lab" style={{ flex: '2 1 240px' }}>توضیح روی فهرست (اختیاری)<input dir="auto" value={note} onChange={(e) => setNote(e.target.value)} /></label></div>
      <DocPick docs={open} sel={sel} setSel={setSel} tag={(d) => { const c = copies.get(d.id); return c?.cr ? <Dot c="#d97706">در حال بازنگری</Dot> : <>Rev {revs.get(d.id)}</> }} />
      {moving > 0 && <p className="bd-note" role="note">{fa(moving)} مدرک انتخاب‌شده با درخواست تغییر در حال بازنگری است. نسخهٔ جاری آن خارج می‌شود و پس از تأیید ویرایش تازه باید جایگزین شود.</p>}
    </Dlg>)
}
