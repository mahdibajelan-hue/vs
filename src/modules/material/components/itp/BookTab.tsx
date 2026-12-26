import { useMemo, useState } from 'react'
import { Check, Download, FileArchive, Link2, Loader2, Lock, Printer, Search } from 'lucide-react'
import { Chip, Section, fmtD } from '../../../finance/components/fn'
import { JalaliDateInput } from '../../../../components/common/JalaliDateInput'
import { lightHtml } from '../../../../components/common/DocMark'
import { openPrintDocument } from '../../../../lib/printWindow'
import { usePaperParties } from '../../../../lib/paperParties'
import { useSystemStore } from '../../../../store/useSystemStore'
import { act, engineeringDocs, openEng } from '../../lib/itp/api'
import { bookFiles, bookHtml, bookZip } from '../../lib/itp/book'
import { CHAPTERS, DOC_FA, PAPER_CHAPTERS, type BookDoc, type Dossier, type EngLink, type FileRef } from '../../lib/itp/model'
import { Area, Field, FileLinks, Files, Sheet, fa } from './bits'

type Go = { doc: BookDoc; step: 'attach' | 'return' | 'need' } | { doc: null; step: 'add' | 'close' | 'reopen' }
/** The Final Book as it fills: what the file proves by itself is ticked by the server, the papers are handed in and approved here. */
export function BookTab({ d, reload }: { d: Dossier; reload: () => void }) {
  const [go, setGo] = useState<Go | null>(null), [q, setQ] = useState(''), [zip, setZip] = useState('')
  const parties = usePaperParties(d.master_project_id), ctx = { project: d.project ?? '', parties }
  const live = d.status === 'open' && !d.book_locked, consultant = live && d.sides.includes('consultant'), hand = live && (d.sides.includes('contractor') || d.sides.includes('consultant'))
  const files = useMemo(() => bookFiles(d), [d]), words = q.trim().toLowerCase().split(/\s+/).filter(Boolean), hit = (...s: string[]) => words.every((w) => s.join(' ').toLowerCase().includes(w))
  const docs = new Map(d.docs.map((x) => [x.id, x])), need = d.book.filter((b) => b.need === 'required')
  const doc = async (x: BookDoc, step: string, p: Record<string, unknown>, what: string) => { if (await act('mtl_book_doc', { p_dossier: d.id, p_doc: x.id, p_step: step, p }, what)) reload() }
  const print = () => { openPrintDocument(bookHtml(d, ctx), { print: true, delay: 700, mark: d.book_locked ? lightHtml('mtl_dossiers', d.id) : undefined }) }
  const save = async () => {
    setZip('آماده‌سازی…')
    try {
      const { blob, missing } = await bookZip(d, ctx, (n, all) => setZip(`${fa(n)} از ${fa(all)} فایل`))
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `FinalBook-${d.code}${d.book_rev ? `-Rev${d.book_rev}` : ''}.zip`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60_000)
      if (missing.length) useSystemStore.getState().setStorageError(`این فایل‌ها در بسته نیامد، چون باز نشد: ${missing.join('، ')}`)
    } catch { useSystemStore.getState().setStorageError('بستهٔ Final Book ساخته نشد؛ دوباره تلاش کنید.') } finally { setZip('') }
  }
  const auto: Record<number, string> = { 1: 'identity', 3: 'itp', 5: 'points', 6: 'analysis', 7: 'ncr', 8: 'release' }
  return (
    <>
      <Section title={`Final Book${d.book_rev ? ` · ویرایش ${fa(d.book_rev)}` : ''}`} hint={d.book_locked ? `${d.book_closed_name} در ${fmtD(d.book_closed_at?.slice(0, 10))} آن را تحویل گرفت و قفل شد.` : `${fa(need.filter((b) => b.done).length)} از ${fa(need.length)} مورد الزامی کامل است. مدرک نرسیده، منقضی یا تأییدنشده حساب نمی‌شود.`}
        action={<div className="qd-acts"><button className="im-btn im-btn-sm" onClick={print}><Printer size={14} /> چاپ یا PDF</button><button className="im-btn im-btn-sm" disabled={!!zip} onClick={() => void save()}>{zip ? <><Loader2 size={14} className="animate-spin" /> {zip}</> : <><FileArchive size={14} /> خروجی کامل (ZIP، {fa(files.length)} فایل)</>}</button>{d.sides.includes('employer') && live && <button className="im-btn im-btn-primary im-btn-sm" disabled={d.percent < 100} title={d.percent < 100 ? 'پس از کامل شدن همهٔ موارد الزامی' : undefined} onClick={() => setGo({ doc: null, step: 'close' })}><Lock size={14} /> تحویل و قفل</button>}{d.book_locked && (d.sides.includes('employer') || d.sides.includes('consultant')) && <button className="im-btn im-btn-sm" onClick={() => setGo({ doc: null, step: 'reopen' })}>بازگشایی برای مدرک تازه</button>}</div>}>
        <div className="qd-percent" role="progressbar" aria-valuenow={d.percent} aria-valuemin={0} aria-valuemax={100} aria-label="آمادگی Final Book"><i style={{ width: `${d.percent}%` }} /><b>{fa(d.percent)}٪</b></div>
        <label className="qd-search"><Search size={14} aria-hidden /><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="جست‌وجو در مدرک‌ها و فایل‌های این پرونده" aria-label="جست‌وجو در Final Book" /></label>
      </Section>
      {words.length > 0 ? <Section title="نتیجهٔ جست‌وجو" flush><ul className="qd-book">{files.filter((f) => hit(f.label, f.file.name, CHAPTERS[f.chapter])).map((f) => <li key={f.chapter + f.file.path}><span className="nm"><b dir="auto">{f.label}</b><small>فصل {fa(f.chapter)}: {CHAPTERS[f.chapter]}</small></span>{f.bucket === 'mtl-docs' ? <FileLinks files={[f.file]} /> : <span dir="auto">{f.file.name}</span>}</li>)}</ul>{!files.some((f) => hit(f.label, f.file.name, CHAPTERS[f.chapter])) && <p className="im-helper qd-pad">فایلی با این نام نیست.</p>}</Section>
        : Object.keys(CHAPTERS).map(Number).map((c) => {
          const lines = d.book.filter((b) => b.chapter === c), auto1 = lines.find((b) => b.key === auto[c]), papers = lines.filter((b) => docs.has(b.key)), extra = files.filter((f) => f.chapter === c && !papers.length)
          if (!lines.length && !(hand && c === 12)) return null
          return (
            <section key={c} className="qd-chapter"><h3><i>{fa(c)}</i>{CHAPTERS[c]}{auto1 && <span className={auto1.done ? 'ok' : 'wait'}>{auto1.done ? <><Check size={13} /> کامل</> : auto1.state || 'هنوز کامل نیست'}</span>}</h3>
              {extra.length > 0 && <details><summary>{fa(extra.length)} فایل</summary><FileLinks files={extra.map((f) => ({ ...f.file, name: `${f.label} — ${f.file.name}` }))} /></details>}
              {papers.length > 0 && <ul className="qd-book">{papers.map((b) => { const x = docs.get(b.key)!, last = x.files.at(-1), expired = b.state === 'منقضی'; return (
                <li key={b.key} className={x.need === 'na' ? 'na' : ''}><span className="nm"><b dir="auto">{x.title}</b><small>{x.need === 'required' ? 'الزامی' : x.need === 'optional' ? 'اختیاری' : `نامربوط: ${x.na_reason}`}{x.before_ship && x.need === 'required' && ' · پیش از حمل'}{x.expires_on && ` · اعتبار تا ${fmtD(x.expires_on)}`}{x.status === 'approved' && x.decided_name && ` · تأیید ${x.decided_name}`}</small>{x.note && x.status === 'returned' && <em dir="auto">علت برگشت: {x.note}</em>}</span>
                  <span className="fl">{last && <FileLinks files={[last]} />}{x.files.length > 1 && <details><summary>{fa(x.files.length - 1)} نسخهٔ قبلی</summary><FileLinks files={x.files.slice(0, -1).reverse()} /></details>}{x.link && <button type="button" className="mt-linkbtn" onClick={() => void openEng(x.link!)}><Link2 size={11} /> <bdi dir="ltr">{x.link.no} Rev.{x.link.rev}</bdi></button>}</span>
                  {x.need !== 'na' && <Chip tone={expired ? 'bad' : x.need === 'optional' && x.status === 'missing' ? 'neutral' : DOC_FA[x.status].tone}>{expired ? 'منقضی' : DOC_FA[x.status].label}</Chip>}
                  {live && <span className="ac">{hand && <button type="button" className="im-btn im-btn-sm" onClick={() => setGo({ doc: x, step: 'attach' })}>{x.files.length || x.link ? 'نسخهٔ تازه' : 'بارگذاری'}</button>}{consultant && x.status === 'submitted' && <><button type="button" className="im-btn im-btn-primary im-btn-sm" onClick={() => void doc(x, 'approve', {}, 'تأیید مدرک')}>تأیید</button><button type="button" className="im-btn im-btn-sm" onClick={() => setGo({ doc: x, step: 'return' })}>برگشت</button></>}{consultant && <button type="button" className="mt-linkbtn" onClick={() => setGo({ doc: x, step: 'need' })}>الزام</button>}</span>}</li>
              ) })}</ul>}
            </section>
          )
        })}
      {hand && !words.length && <button type="button" className="im-btn im-btn-sm" onClick={() => setGo({ doc: null, step: 'add' })}><Download size={14} /> افزودن مدرک دیگر به فهرست</button>}
      {go && <BookSheet d={d} go={go} onClose={() => { setGo(null); reload() }} />}
    </>
  )
}

function BookSheet({ d, go, onClose }: { d: Dossier; go: Go; onClose: () => void }) {
  const x = go.doc, [note, setNote] = useState(''), [files, setFiles] = useState<FileRef[]>([]), [rev, setRev] = useState(''), [until, setUntil] = useState(x?.expires_on ?? ''), [link, setLink] = useState<EngLink | null>(null), [eng, setEng] = useState<EngLink[] | null>(null), [q, setQ] = useState('')
  const [need, setNeed] = useState<BookDoc['need']>(x?.need ?? 'required'), [ship, setShip] = useState(x?.before_ship ?? false), [chapter, setChapter] = useState(12), [title, setTitle] = useState('')
  const call = (p: Record<string, unknown>, what: string) => act('mtl_book_doc', { p_dossier: d.id, p_doc: x?.id ?? null, p_step: go.step, p }, what)
  if (go.step === 'close') return <Sheet signed title="تحویل Final Book" subtitle="پس از امضا قفل می‌شود. مدرک بعدی یعنی ویرایش تازه." submitLabel="امضا و تحویل" onClose={onClose} onSubmit={() => act('mtl_book_close', { p_dossier: d.id, p_note: note }, 'تحویل Final Book')}><Field label="توضیح"><Area label="توضیح" value={note} onChange={setNote} /></Field></Sheet>
  if (go.step === 'reopen') return <Sheet title="بازگشایی Final Book" submitLabel="بازگشایی" disabled={!note.trim()} onClose={onClose} onSubmit={() => act('mtl_book_reopen', { p_dossier: d.id, p_reason: note }, 'بازگشایی Final Book')}><Field label="علت" required><Area label="علت" value={note} onChange={setNote} /></Field></Sheet>
  if (go.step === 'add') return (
    <Sheet title="مدرک تازه در فهرست Final Book" submitLabel="افزودن" disabled={!title.trim()} onClose={onClose} onSubmit={() => call({ chapter, title, need, before_ship: ship }, 'افزودن مدرک')}>
      <Field label="عنوان مدرک" required><input dir="auto" value={title} onChange={(e) => setTitle(e.target.value)} /></Field><div className="fn-form-grid"><Field label="فصل"><select aria-label="فصل" value={chapter} onChange={(e) => setChapter(Number(e.target.value))}>{PAPER_CHAPTERS.map((c) => <option key={c} value={c}>{CHAPTERS[c]}</option>)}</select></Field><Field label="الزام"><select aria-label="الزام" value={need} onChange={(e) => setNeed(e.target.value as 'required')}><option value="required">الزامی</option><option value="optional">اختیاری</option></select></Field></div>
      <label className="qd-check"><input type="checkbox" checked={ship} onChange={(e) => setShip(e.target.checked)} /> پیش از حمل لازم است (شرط Release Note)</label>
    </Sheet>
  )
  if (go.step === 'need') return (
    <Sheet title="الزام مدرک" subtitle={x?.title} submitLabel="ثبت" disabled={need === 'na' && !note.trim()} onClose={onClose} onSubmit={() => call({ need, note, before_ship: ship }, 'تغییر الزام')}>
      <Field label="این مدرک برای این کالا"><select aria-label="الزام" value={need} onChange={(e) => setNeed(e.target.value as 'required')}><option value="required">الزامی است</option><option value="optional">اختیاری است</option><option value="na">نامربوط است</option></select></Field>{need === 'na' && <Field label="علت" required><Area label="علت" rows={2} value={note} onChange={setNote} /></Field>}
      {need === 'required' && <label className="qd-check"><input type="checkbox" checked={ship} onChange={(e) => setShip(e.target.checked)} /> پیش از حمل لازم است (شرط Release Note)</label>}
    </Sheet>
  )
  if (go.step === 'return') return <Sheet title="برگشت مدرک" subtitle={x?.title} submitLabel="برگشت" danger disabled={!note.trim()} onClose={onClose} onSubmit={() => call({ note }, 'برگشت مدرک')}><Field label="علت" required><Area label="علت" value={note} onChange={setNote} /></Field></Sheet>
  const find = async (s: string) => { setQ(s); setEng(await engineeringDocs(d.master_project_id, s)) }
  return (
    <Sheet title={x?.title ?? ''} subtitle="نسخه‌های قبلی در پرونده می‌ماند و مشاور نسخهٔ تازه را بررسی می‌کند." submitLabel="ثبت برای تأیید" disabled={!files.length && !link} onClose={onClose} onSubmit={() => call({ files, ...(link ? { link } : {}), rev, expires_on: until, note }, 'ثبت مدرک')}>
      <Field label="فایل" required={!link}><Files projectId={d.master_project_id} files={files} onChange={setFiles} /></Field>
      {x && x.chapter === 2 && <Field label="یا مدرک مصوب از ماژول مهندسی" hint="فایل دوباره بارگذاری نمی‌شود؛ همان نسخهٔ مصوب به پرونده وصل می‌شود.">{link ? <span className="qd-file"><bdi dir="ltr">{link.no} Rev.{link.rev}</bdi> <span dir="auto">{link.title}</span><button type="button" className="mt-linkbtn" onClick={() => setLink(null)}>برداشتن</button></span> : eng == null ? <button type="button" className="im-btn im-btn-sm" onClick={() => void find('')}><Link2 size={13} /> انتخاب از مدارک مهندسی</button> : <><input type="search" aria-label="جست‌وجوی مدرک مهندسی" placeholder="شماره یا عنوان مدرک" value={q} onChange={(e) => void find(e.target.value)} /><ul className="qd-pick">{eng.map((e) => <li key={e.id}><button type="button" onClick={() => setLink(e)}><b dir="auto">{e.title}</b><small><bdi dir="ltr">{e.no} · Rev.{e.rev}</bdi></small></button></li>)}</ul>{!eng.length && <p className="im-helper">مدرک مصوبی که فایل داشته باشد پیدا نشد.</p>}</>}</Field>}
      <div className="fn-form-grid"><Field label="شمارهٔ نسخه"><input dir="ltr" value={rev} onChange={(e) => setRev(e.target.value)} /></Field><Field label="اعتبار تا (اگر دارد)"><JalaliDateInput value={until} onChange={setUntil} /></Field></div>
      <Field label="توضیح"><Area label="توضیح" rows={2} value={note} onChange={setNote} /></Field>
    </Sheet>
  )
}
