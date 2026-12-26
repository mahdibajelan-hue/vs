import { useMemo, useState } from 'react'
import { FileUp, Loader2 } from 'lucide-react'
import { ModalPortal } from '../../../components/common/ModalPortal'
import { fa } from '../components/common'
import { compare, draftOfPdf, draftOfWorkbook, type Draft } from './book'
import { usePriceLib } from './usePriceLib'

/** reads one price list file: Excel by its columns, PDF by where its words stand */
async function readDraft(file: File, say: (t: string) => void): Promise<Draft> {
  if (/\.pdf$/i.test(file.name)) {
    const [{ openPdf, isLocked }, { rowsFromPages }] = await Promise.all([import('../../basicdesign/review/pdf'), import('./pdfTable')])
    const url = URL.createObjectURL(file), task = openPdf(url)
    try {
      const pdf = await task.ready.catch((e) => { throw new Error(isLocked(e) ? 'این PDF رمز دارد؛ نسخهٔ بدون رمز را بیاورید.' : 'این فایل PDF سالم نیست.') }), { pageBits } = await import('../../basicdesign/review/pdf'), pages = []
      for (let i = 1; i <= pdf.numPages; i++) { if (i % 5 === 1) say(`صفحهٔ ${fa(i)} از ${fa(pdf.numPages)}`); pages.push(await pageBits(pdf, i)) }
      const r = rowsFromPages(pages); return draftOfPdf(r.rows, file.name, r.warnings)
    } finally { task.close(); URL.revokeObjectURL(url) }
  }
  const [{ parsePriceWorkbook }, { readWorkbookGrids }] = await Promise.all([import('../lib/priceBookImport'), import('../lib/priceBookXlsx')])
  return draftOfWorkbook(parsePriceWorkbook(await readWorkbookGrids(file, 30000), file.name))
}

export function ImportBook({ onClose, onDone }: { onClose: () => void; onDone: (id: string) => void }) {
  const lib = usePriceLib(), [draft, setDraft] = useState<Draft | null>(null), [file, setFile] = useState(''), [title, setTitle] = useState(''), [disc, setDisc] = useState(''), [year, setYear] = useState(''), [prev, setPrev] = useState(''), [busy, setBusy] = useState(''), [err, setErr] = useState('')
  const pick = async (f: File | undefined) => {
    if (!f) return
    setErr(''); setDraft(null); setBusy('در حال خواندن فایل')
    try {
      const d = await readDraft(f, (t) => setBusy(`در حال خواندن، ${t}`))
      if (!d.items.length) setErr(d.warnings[0] ?? 'ردیفی در این فایل پیدا نشد. ستون‌های شماره، شرح، واحد و بهای واحد لازم است.')
      else { setDraft(d); setFile(f.name); setTitle(d.title); setDisc(d.discipline); setYear(d.year ? String(d.year) : ''); const old = lib.books.find((b) => b.status === 'active' && d.discipline && b.discipline === d.discipline && (b.year ?? 0) < (d.year ?? 9999)); await choose(old?.id ?? '') }
    } catch (e) { setErr(e instanceof Error && /[\u0600-\u06ff]/.test(e.message) ? e.message : 'فایل خوانده نشد. سالم بودن آن را بررسی کنید.') }
    setBusy('')
  }
  const choose = async (id: string) => { setPrev(id); if (id) await lib.loadItems(id) }
  const old = prev ? lib.items[prev] : undefined, diff = useMemo(() => (draft && old ? compare(old, draft.items) : null), [draft, old])
  const n = (k: string) => diff?.filter((c) => c.kind === k).length ?? 0
  const rise = useMemo(() => { const xs = diff?.filter((c) => c.kind === 'price' && c.before!.unitPrice > 0).map((c) => c.now!.unitPrice / c.before!.unitPrice).sort((a, b) => a - b) ?? []; return xs.length ? xs[Math.floor(xs.length / 2)] - 1 : null }, [diff])
  const items = draft?.items ?? [], doubt = items.filter((i) => i.doubt), extra = items.filter((i) => i.kind !== 'main'), y = Number(year.replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 1776))) || null
  const save = async () => { if (!draft) return; setBusy('در حال ذخیره'); const id = await lib.addBook(draft, { title: title.trim(), discipline: disc.trim(), year: y, source: file, previousId: prev || null }); setBusy(''); if (id) onDone(id) }
  return (
    <ModalPortal>
      <div className="im-overlay"><div className="im-modal" style={{ maxWidth: 860 }} role="dialog" aria-modal="true" aria-label="افزودن فهرست‌بها به مرجع">
        <div className="im-modal-head"><div><div className="im-modal-title">افزودن فهرست‌بها به مرجع</div><p className="im-helper" style={{ margin: 0 }}>اکسل مطمئن‌تر است. از PDF متنی هم خوانده می‌شود، ولی PDF اسکن‌شده متنی برای خواندن ندارد.</p></div><button className="im-modal-close" onClick={onClose} aria-label="بستن">✕</button></div>
        <div style={{ padding: '4px 18px 16px', display: 'grid', gap: 14, maxHeight: '70vh', overflow: 'auto' }}>
          <label className="im-btn" style={{ justifySelf: 'start', cursor: 'pointer' }}><FileUp size={15} /> {file ? 'فایل دیگر' : 'انتخاب فایل'}<input type="file" accept=".xlsx,.xls,.pdf" hidden disabled={!!busy} onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = '' }} /></label>
          {busy && <p role="status" style={{ margin: 0, display: 'flex', gap: 8, alignItems: 'center' }}><Loader2 size={16} className="animate-spin" aria-hidden /> {busy}</p>}
          {err && <p className="ex-bad" role="alert" style={{ margin: 0, lineHeight: 1.9 }}>{err}</p>}
          {draft && <>
            <div className="ex-sheet-grid">
              <label className="wide">نام فهرست<input value={title} onChange={(e) => setTitle(e.target.value)} dir="auto" /></label>
              <label>رشته<input value={disc} list="pl-disc" onChange={(e) => setDisc(e.target.value)} placeholder="مثلاً خطوط لوله" /><datalist id="pl-disc">{[...new Set(lib.books.map((b) => b.discipline).filter(Boolean))].map((d) => <option key={d} value={d} />)}</datalist></label>
              <label>سال<input value={year} inputMode="numeric" onChange={(e) => setYear(e.target.value)} placeholder="۱۴۰۴" /></label>
              <label className="wide">نسخهٔ تازهٔ کدام فهرست است؟<select value={prev} onChange={(e) => void choose(e.target.value)}><option value="">فهرست جدید است</option>{lib.books.map((b) => <option key={b.id} value={b.id}>{b.title}</option>)}</select></label>
            </div>
            <ul className="pl-diff"><li><b>{fa(items.length)}</b> ردیف خوانده شد</li><li><b>{fa(items.length - extra.length)}</b> ردیف اصلی</li><li><b>{fa(extra.length)}</b> اضافه‌بها یا کسربها</li><li><b>{fa(doubt.length)}</b> نیازمند بازبینی</li></ul>
            {draft.warnings.slice(0, 5).map((w) => <p key={w} className="ex-warn" style={{ margin: 0, lineHeight: 1.9 }}>{w}</p>)}
            {diff && <div><h4 style={{ margin: '0 0 6px' }}>تفاوت با نسخهٔ قبل</h4>
              <ul className="pl-diff"><li><b>{fa(n('price'))}</b> ردیف فقط قیمتش عوض شده{rise != null && ` (میانهٔ تغییر ${fa(rise * 100, 1)}٪)`}</li><li><b>{fa(n('same'))}</b> بدون تغییر</li><li><b>{fa(n('text'))}</b> شرحش عوض شده</li><li><b>{fa(n('unit'))}</b> واحدش عوض شده</li><li><b>{fa(n('new'))}</b> ردیف تازه</li><li><b>{fa(n('gone'))}</b> ردیف حذف‌شده</li></ul>
              {(['unit', 'text', 'new', 'gone'] as const).filter((k) => n(k) > 0).map((k) => <details key={k} className="pl-fold"><summary>{{ unit: 'واحد عوض شده', text: 'شرح عوض شده', new: 'ردیف‌های تازه', gone: 'ردیف‌های حذف‌شده' }[k]} <small>{fa(n(k))}</small></summary>{diff.filter((c) => c.kind === k).slice(0, 80).map((c, i) => <div key={i} className="pl-line"><div><bdi className="fn-code">{(c.now ?? c.before)!.itemNo}</bdi> {(c.now ?? c.before)!.description}{c.kind === 'text' && <small>قبلاً: {c.before!.description}</small>}{c.kind === 'unit' && <small>{c.before!.unit} ← {c.now!.unit}</small>}</div><div /></div>)}{n(k) > 80 && <p className="im-helper">و {fa(n(k) - 80)} مورد دیگر</p>}</details>)}
            </div>}
            {doubt.length > 0 && <details className="pl-fold"><summary>ردیف‌های نیازمند بازبینی <small>پس از ذخیره هم در مرجع جدا دیده می‌شوند</small></summary>{doubt.slice(0, 60).map((i, k) => <div key={k} className="pl-line"><div><bdi className="fn-code">{i.itemNo}</bdi> {i.description}<small className="ex-warn">{i.doubt}</small></div><div /></div>)}</details>}
          </>}
        </div>
        <div className="fn-form-foot"><button className="im-btn im-btn-primary" disabled={!draft || !title.trim() || !!busy} onClick={() => void save()}>{prev ? 'ذخیرهٔ نسخهٔ تازه' : 'ذخیره در مرجع'}</button><button className="im-btn" onClick={onClose}>انصراف</button></div>
      </div></div>
    </ModalPortal>
  )
}
