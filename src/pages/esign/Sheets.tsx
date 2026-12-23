import { useCallback, useEffect, useRef, useState } from 'react'
import { FilePlus2, Loader2, X } from 'lucide-react'
import { supabase } from '../../lib/supabaseClient'
import { DOC_STATUS, explainEsign, sealedPdf, sha256Hex, sheetCreate, sheetList, verifyUrl, type SheetFile, type SheetRow } from '../../lib/esign'
import { formatJalaliFa } from '../../lib/jalali'

const fa = (n: number | string) => String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d])
const MM: [string, number, number][] = [['A0', 841, 1189], ['A1', 594, 841], ['A2', 420, 594], ['A3', 297, 420], ['A4', 210, 297]]
/** the sheet of paper by its size in points */
const formatOf = (w: number, h: number) => { const a = (Math.min(w, h) / 72) * 25.4, b = (Math.max(w, h) / 72) * 25.4; return MM.find(([, x, y]) => Math.abs(x - a) < 6 && Math.abs(y - b) < 8)?.[0] ?? `${Math.round(a)}×${Math.round(b)} mm` }
async function look(f: File): Promise<SheetFile> {
  const data = new Uint8Array(await f.arrayBuffer()), out: SheetFile = { name: f.name, size: f.size, sha256: await sha256Hex(data) }
  if (/\.pdf$/i.test(f.name)) try { const { PDFDocument } = await import('pdf-lib'), d = await PDFDocument.load(data, { ignoreEncryption: true, updateMetadata: false }), p = d.getPages(); out.pages = p.length; out.format = [...new Set(p.slice(0, 200).map((x) => formatOf(x.getWidth(), x.getHeight())))].slice(0, 3).join('، ') } catch { /* the hash is what matters */ }
  return out
}
const EMPTY = { title: '', no: '', rev: '', source: '', note: '', project: '' }

/**
 * «شناسنامهٔ اصالت»: a sealed sheet for drawings and files that came from outside. The files themselves are not touched and
 * not uploaded; their hash, pages and size are frozen, signed by the person who makes the sheet and sealed by the server.
 */
export function Sheets() {
  const [rows, setRows] = useState<SheetRow[] | null>(null), [projects, setProjects] = useState<{ id: string; name: string }[]>([]), [f, setF] = useState(EMPTY), [files, setFiles] = useState<SheetFile[]>([]), [busy, setBusy] = useState(''), [err, setErr] = useState(''), [ok, setOk] = useState(''), ref = useRef<HTMLInputElement>(null)
  const load = useCallback(() => { sheetList().then(setRows).catch((e: Error) => setErr(e.message)) }, [])
  useEffect(() => { load(); void supabase.from('master_projects').select('id, official_name').order('official_name').then(({ data }) => setProjects(((data ?? []) as { id: string; official_name: string }[]).map((x) => ({ id: x.id, name: x.official_name })))) }, [load])
  const add = async (list: FileList | null) => { setErr(''); for (const x of Array.from(list ?? []).slice(0, 50 - files.length)) { setBusy(`خواندن ${x.name}`); const r = await look(x); setFiles((p) => (p.some((y) => y.sha256 === r.sha256) ? p : [...p, r])) } setBusy('') }
  const paper = async (id: string) => { const w = window.open('', '_blank'); setErr(''); try { const u = await sealedPdf(id); if (w) w.location.href = u } catch (e) { w?.close(); setErr((e as Error).message) } }
  const save = async () => {
    setBusy('ثبت و امضا…'); setErr(''); setOk('')
    try { const r = await sheetCreate({ ...f, project: f.project || null, files }); setOk(`شناسنامهٔ ${r.code} ثبت شد.`); setF(EMPTY); setFiles([]); load() } catch (e) { setErr(explainEsign((e as Error).message)) } finally { setBusy('') }
  }
  const inp = (k: keyof typeof EMPTY, label: string, ph = '') => <label>{label}<input value={f[k]} placeholder={ph} dir="auto" onChange={(e) => setF({ ...f, [k]: e.target.value })} /></label>
  return (
    <section className="esc-body">
      <div className="esc-lead"><h3>شناسنامهٔ تازه</h3><p>برای نقشه و فایلی که بیرون از فرین ساخته شده است. فایل اصلی تغییر نمی‌کند و بارگذاری نمی‌شود؛ فقط هش آن ثبت و با امضای شما مهر می‌شود. اصل فایل را خودتان نگه دارید.</p></div>
      <form className="esc-form" onSubmit={(e) => { e.preventDefault(); void save() }}>
        {inp('title', 'عنوان سند', 'مثلاً نقشهٔ مسیر قطعهٔ ۲')}{inp('no', 'شمارهٔ مدرک')}{inp('rev', 'بازنگری')}{inp('source', 'صادرکنندهٔ فایل', 'مشاور، پیمانکار یا سازمان')}
        <label>پروژه<select value={f.project} onChange={(e) => setF({ ...f, project: e.target.value })}><option value="">بدون پروژه</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>{inp('note', 'توضیح', 'اختیاری')}
        <div className="is-wide"><input ref={ref} type="file" multiple hidden onChange={(e) => { void add(e.target.files); e.target.value = '' }} /><button type="button" className="esc-btn is-ghost" disabled={!!busy} onClick={() => ref.current?.click()}><FilePlus2 size={15} aria-hidden /> افزودن فایل</button>
          {files.length > 0 && <ul className="esc-files">{files.map((x) => <li key={x.sha256}><bdi>{x.name}</bdi><small>{fa(Math.ceil(x.size / 1024).toLocaleString('en-US'))} کیلوبایت{x.pages ? ` · ${fa(x.pages)} صفحه · ${x.format}` : ''} · <bdi>{x.sha256.slice(0, 16)}…</bdi></small><button type="button" aria-label={`حذف ${x.name}`} onClick={() => setFiles(files.filter((y) => y !== x))}><X size={14} /></button></li>)}</ul>}</div>
        <div className="is-wide"><button type="submit" className="esc-btn" disabled={!!busy || !files.length || f.title.trim().length < 3}>{busy ? <Loader2 size={15} className="animate-spin" /> : null} {busy || 'امضا و ثبت شناسنامه'}</button></div>
      </form>
      {err && <p className="esv-err" role="alert">{err}</p>}{ok && <p className="esv-ok" role="status">{ok}</p>}
      {rows && rows.length > 0 && <div className="esc-tablewrap"><table className="esc-table"><thead><tr><th>شناسه</th><th>سند</th><th>پروژه</th><th>فایل</th><th>ثبت‌کننده</th><th>وضعیت</th><th /></tr></thead><tbody>{rows.map((r) => <tr key={r.id}>
        <td><a href={verifyUrl(r.code)} target="_blank" rel="noreferrer"><code dir="ltr">{r.code}</code></a></td><td><b>{r.title}</b><small> {[r.doc_no, r.revision && `بازنگری ${fa(r.revision)}`].filter(Boolean).join(' · ')}</small></td><td>{r.project ?? '—'}</td><td>{fa(r.files)}</td><td>{r.by}<small> · {formatJalaliFa(r.at.slice(0, 10))}</small></td><td><em className={`esv-chip is-${DOC_STATUS[r.status].tone}`}>{DOC_STATUS[r.status].fa}</em></td>
        <td className="esc-rowacts"><button type="button" onClick={() => void paper(r.document_id)}>شناسنامه</button></td></tr>)}</tbody></table></div>}
      {rows && !rows.length && <p className="esc-empty">هنوز شناسنامه‌ای ثبت نشده است.</p>}
    </section>
  )
}
