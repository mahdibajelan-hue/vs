import { useEffect, useMemo, useState } from 'react'
import { BookPlus, FolderInput, Library, Pencil, Trash2 } from 'lucide-react'
import { Chip, NumInput, Section } from '../../finance/components/fn'
import { FormModal } from '../../finance/components/FormModal'
import { Empty, fa } from '../components/common'
import { plain } from '../lib/linkSuggest'
import { FORM_BY_KEY } from '../lib/formCatalog'
import { useExecutionStore } from '../store/useExecutionStore'
import { build, type LibItem } from './book'
import { ImportBook } from './ImportBook'
import { usePriceLib, type LibBook } from './usePriceLib'
import './pricelib.css'

type Show = 'all' | 'main' | 'extra' | 'doubt'
const KIND = { main: 'ردیف اصلی', surcharge: 'اضافه‌بها', deduct: 'کسربها' } as const
/** «مرجع فهرست‌بها»: price lists for every project, one book per discipline and year; and the patterns earlier contracts taught */
export function LibraryPage({ projectId }: { projectId: string }) {
  const lib = usePriceLib(), ex = useExecutionStore(), [open, setOpen] = useState<string | null>(null), [add, setAdd] = useState(false), [tab, setTab] = useState<'books' | 'rules'>('books')
  useEffect(() => { if (!lib.loaded) void lib.load() }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const book = lib.books.find((b) => b.id === open) ?? null, mine = ex.books.filter((b) => b.projectId === projectId && ex.priceItems.some((i) => i.bookId === b.id))
  const shelves = useMemo(() => { const by = new Map<string, LibBook[]>(); for (const b of lib.books) { const k = b.discipline || 'بدون رشته', l = by.get(k); if (l) l.push(b); else by.set(k, [b]) } return [...by].map(([k, l]) => [k, l.sort((a, b) => (b.year ?? 0) - (a.year ?? 0))] as const).sort((a, b) => a[0].localeCompare(b[0], 'fa')) }, [lib.books])
  if (lib.failed && !lib.loaded) return <Empty>مرجع فهرست‌بها خوانده نشد. <button className="im-btn im-btn-sm" onClick={() => void lib.load()}>دوباره بخوان</button></Empty>
  const take = async (id: string) => { const b = ex.books.find((x) => x.id === id); if (!b) return
    const items = build(ex.priceItems.filter((i) => i.bookId === id).map((i) => ({ itemNo: i.itemNo, spec: i.spec, chapter: i.chapter, chapterNo: '', description: i.description, unit: i.unit, unitPrice: i.unitPrice, starred: i.starred, remark: i.remark, pct: i.surchargePct ?? null, doubt: '' })))
    const made = await lib.addBook({ title: b.title, discipline: b.discipline, year: b.year, items, warnings: [] }, { title: b.title, discipline: b.discipline, year: b.year, source: 'از فهرست‌بهای یک پروژه؛ فقط ردیف‌های همان پیمان' }); if (made) setOpen(made) }
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <div className="pl-filter" role="tablist"><button type="button" role="tab" aria-selected={tab === 'books'} aria-pressed={tab === 'books'} onClick={() => setTab('books')}>فهرست‌های بها<i>{fa(lib.books.length)}</i></button><button type="button" role="tab" aria-selected={tab === 'rules'} aria-pressed={tab === 'rules'} onClick={() => setTab('rules')}>الگوهای اتصال<i>{fa(lib.rules.length)}</i></button></div>
      {tab === 'rules' ? <Rules /> : (
        <Section title="مرجع فهرست‌بها" hint="برای همهٔ پروژه‌ها مشترک است. هر پروژه نسخهٔ خودش را دارد؛ تغییر قیمت یا آمدن سال تازه در مرجع، پیمان‌های جاری را تغییر نمی‌دهد." action={lib.editor && <button className="im-btn im-btn-primary im-btn-sm" onClick={() => setAdd(true)}><BookPlus size={14} /> افزودن از اکسل یا PDF</button>}>
          {!lib.loaded ? <p className="im-helper">در حال خواندن…</p> : lib.books.length === 0 ? <Empty>هنوز فهرستی در مرجع نیست. فایل اکسل یا PDF یک فهرست‌بها را بیاورید{mine.length ? '، یا یکی از فهرست‌های همین پروژه را به مرجع ببرید.' : '.'}</Empty> : (
            <div className="pl-books">
              <div className="pl-shelf">{shelves.map(([k, l]) => <div key={k} style={{ display: 'grid', gap: 4 }}><h4>{k}</h4>{l.map((b) => <button key={b.id} type="button" aria-pressed={open === b.id} onClick={() => setOpen(b.id)}>{b.title}<small>{b.year ? `سال ${b.year.toLocaleString('fa-IR', { useGrouping: false })} · ` : ''}{fa(b.count)} ردیف{b.status === 'superseded' ? ' · نسخهٔ قدیمی' : ''}</small></button>)}</div>)}</div>
              {book ? <Book key={book.id} book={book} projectId={projectId} /> : <p className="im-helper" style={{ margin: 0 }}>یک فهرست را از کنار انتخاب کنید.</p>}
            </div>)}
          {lib.editor && lib.loaded && mine.length > 0 && <details className="pl-fold" style={{ marginTop: 14 }}><summary>فهرست‌های همین پروژه <small>برای بردن به مرجع</small></summary>{mine.map((b) => <div key={b.id} className="pl-line"><div>{b.title}<small>{fa(ex.priceItems.filter((i) => i.bookId === b.id).length)} ردیف</small></div><div><button className="im-btn im-btn-sm" onClick={() => void take(b.id)}><Library size={13} /> ببر به مرجع</button></div></div>)}</details>}
        </Section>)}
      {add && <ImportBook onClose={() => setAdd(false)} onDone={(id) => { setAdd(false); setOpen(id) }} />}
    </div>
  )
}

function Book({ book, projectId }: { book: LibBook; projectId: string }) {
  const lib = usePriceLib(), ex = useExecutionStore(), items = lib.items[book.id], [q, setQ] = useState(''), [show, setShow] = useState<Show>('all'), [most, setMost] = useState(120), [edit, setEdit] = useState<LibItem | null>(null), [busy, setBusy] = useState(false)
  useEffect(() => { void lib.loadItems(book.id) }, [book.id]) // eslint-disable-line react-hooks/exhaustive-deps
  // each surcharge stands under the first row it is added to
  const rows = useMemo(() => {
    const xs = items ?? [], words = plain(q).split(' ').filter(Boolean), nos = new Set(xs.filter((i) => i.kind === 'main').map((i) => i.itemNo)), under = new Map<string, LibItem[]>()
    for (const i of xs) if (i.kind !== 'main' && i.parents[0] && nos.has(i.parents[0])) under.set(i.parents[0], [...(under.get(i.parents[0]) ?? []), i])
    const placed = new Set([...under.values()].flat()), seen = new Set<string>(), out: LibItem[] = []
    for (const i of xs) { if (placed.has(i)) continue; out.push(i); if (!seen.has(i.itemNo)) { seen.add(i.itemNo); out.push(...(under.get(i.itemNo) ?? [])) } }
    return out.filter((i) => (show === 'all' || (show === 'main' ? i.kind === 'main' : show === 'extra' ? i.kind !== 'main' : !!i.doubt)) && words.every((w) => `${plain(i.description)} ${i.itemNo} ${plain(i.spec)}`.includes(w)))
  }, [items, q, show])
  if (!items) return <p className="im-helper">در حال خواندن ردیف‌ها…</p>
  const count = { all: items.length, main: items.filter((i) => i.kind === 'main').length, extra: items.filter((i) => i.kind !== 'main').length, doubt: items.filter((i) => i.doubt).length }
  const canUse = ex.can(projectId, 'edit_activities')
  const bring = async () => {
    if (ex.books.some((b) => b.projectId === projectId && b.title === book.title && b.year === book.year) && !window.confirm('این پروژه فهرستی با همین نام و سال دارد. یک نسخهٔ دیگر هم افزوده شود؟')) return
    setBusy(true)
    const id = await ex.saveBook({ projectId, title: book.title, discipline: book.discipline, year: book.year, season: '', version: 1, note: 'از مرجع فهرست‌بها' })
    if (id) await ex.saveItems(id, items.map((i) => ({ itemNo: i.itemNo, spec: i.spec, description: i.description, unit: i.unit, unitPrice: i.unitPrice, chapter: i.chapter, starred: i.starred, remark: i.condition, groupCode: '', groupTitle: '', parentItemNo: i.parents[0] ?? '', surchargePct: i.surchargePct })))
    setBusy(false); if (id) window.alert('فهرست به این پروژه آمد. در «فهرست‌ها، مقادیر پیمان، تقویم و قواعد ← افزودن از فهرست‌بها» ردیف‌های پیمان را بردارید.')
  }
  let chapter = ''
  return (
    <div>
      <div className="pl-filter">
        <input value={q} onChange={(e) => { setQ(e.target.value); setMost(120) }} placeholder="جستجو در شرح یا شماره" aria-label="جستجو در فهرست‌بها" style={{ width: 230 }} />
        {([['all', 'همه'], ['main', 'اصلی'], ['extra', 'اضافه‌بها'], ['doubt', 'نیازمند بازبینی']] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={show === k} onClick={() => { setShow(k); setMost(120) }}>{l}<i>{fa(count[k])}</i></button>)}
        <span style={{ marginInlineStart: 'auto', display: 'inline-flex', gap: 8 }}>
          {canUse && <button className="im-btn im-btn-sm" disabled={busy} onClick={() => void bring()}><FolderInput size={13} /> {busy ? 'در حال آوردن…' : 'آوردن به این پروژه'}</button>}
          {lib.editor && <button className="im-btn im-btn-sm" onClick={() => { if (window.confirm(`«${book.title}» با ${fa(items.length)} ردیف از مرجع حذف شود؟ نسخه‌هایی که پروژه‌ها دارند باقی می‌مانند.`)) void lib.removeBook(book.id) }}><Trash2 size={13} /> حذف از مرجع</button>}
        </span>
      </div>
      {book.source && <p className="im-helper" style={{ margin: '0 0 8px' }}>منبع: {book.source}</p>}
      <div className="fn-tbl-wrap" style={{ maxHeight: 'none' }}><table className="pl-table">
        <thead><tr><th>شماره</th><th>شرح</th><th>واحد</th><th className="num">بهای واحد (ریال)</th>{lib.editor && <th />}</tr></thead>
        <tbody>{rows.slice(0, most).flatMap((i) => {
          const head = !q && i.chapter && i.chapter !== chapter && i.kind === 'main' ? (chapter = i.chapter) : null
          return [head && <tr key={`c${i.id}`} data-chapter><td colSpan={lib.editor ? 5 : 4}>{head}</td></tr>,
            <tr key={i.id} data-kind={i.kind}><td><bdi className="fn-code">{i.itemNo}</bdi></td>
              <td>{i.description}{i.spec && ` — ${i.spec}`}{i.kind !== 'main' && <small>{KIND[i.kind]}{i.surchargePct != null && ` ${fa(i.surchargePct, 2)}٪`}{i.parents.length > 0 && <> روی ردیف {i.parents.slice(0, 3).map((p) => <bdi key={p} className="fn-code" style={{ marginInlineEnd: 6 }}>{p}</bdi>)}{i.parents.length > 3 &&  `و ${fa(i.parents.length - 3)} ردیف دیگر`}</>}{i.condition && <> · شرط: {i.condition}</>}</small>}{i.doubt && <small className="ex-warn">{i.doubt}</small>}</td>
              <td>{i.unit || '—'}{i.starred && <Chip tone="warn">ستاره‌دار</Chip>}</td>
              <td className="num">{lib.editor ? <NumInput value={i.unitPrice} decimals={0} grouped label={`بهای واحد ${i.itemNo}`} onCommit={(n) => { if (n >= 0) void lib.editItem(book.id, i.id!, { unitPrice: n }) }} /> : fa(i.unitPrice)}</td>
              {lib.editor && <td><button className="im-btn im-btn-sm" aria-label={`ویرایش ردیف ${i.itemNo}`} onClick={() => setEdit(i)}><Pencil size={12} /></button></td>}</tr>]
        })}</tbody></table></div>
      {rows.length === 0 && <p className="im-helper">ردیفی با این مشخصات نیست.</p>}
      {rows.length > most && <button className="im-btn im-btn-sm" style={{ marginTop: 10 }} onClick={() => setMost(most + 300)}>نمایش {fa(Math.min(300, rows.length - most))} ردیف دیگر از {fa(rows.length - most)}</button>}
      {edit && <FormModal title={`ویرایش ردیف ${edit.itemNo}`} submitLabel="ذخیره" fields={[
        { key: 'itemNo', label: 'شمارهٔ ردیف', kind: 'text', required: true }, { key: 'kind', label: 'نوع', kind: 'select', required: true, options: Object.entries(KIND).map(([value, label]) => ({ value, label })) },
        { key: 'description', label: 'شرح', kind: 'area', required: true, span: 2 }, { key: 'unit', label: 'واحد', kind: 'text' }, { key: 'unitPrice', label: 'بهای واحد (ریال)', kind: 'money' },
        { key: 'parents', label: 'روی کدام ردیف‌ها (شماره‌ها با ویرگول)', kind: 'text', span: 2, show: (v) => v.kind !== 'main' }, { key: 'condition', label: 'شرط پرداخت', kind: 'text', span: 2, show: (v) => v.kind !== 'main' }, { key: 'surchargePct', label: 'درصد', kind: 'num', show: (v) => v.kind !== 'main' },
      ]} initial={{ itemNo: edit.itemNo, kind: edit.kind, description: edit.description, unit: edit.unit, unitPrice: edit.unitPrice, parents: edit.parents.join('، '), condition: edit.condition, surchargePct: edit.surchargePct ?? '' }} onClose={() => setEdit(null)}
        onSubmit={async (v) => { const kind = v.kind as LibItem['kind'], ok = await lib.editItem(book.id, edit.id!, { itemNo: String(v.itemNo).trim(), kind, description: String(v.description).trim(), unit: String(v.unit ?? '').trim(), unitPrice: Number(v.unitPrice) || 0, parents: kind === 'main' ? [] : plain(String(v.parents ?? '')).split(/[،,\s]+/).filter(Boolean), condition: kind === 'main' ? '' : String(v.condition ?? '').trim(), surchargePct: kind === 'main' || v.surchargePct === '' || v.surchargePct == null ? null : Number(v.surchargePct), doubt: '' }); if (ok) setEdit(null) }} />}
    </div>
  )
}

function Rules() {
  const lib = usePriceLib(), [q, setQ] = useState(''), words = plain(q).split(' ').filter(Boolean)
  const say = (s: string) => { if (s.startsWith('work:')) return s.slice(5); const [f, k] = s.slice(5).split('|'), d = FORM_BY_KEY[f]; return `${d?.title ?? f}: ${d?.metrics.find((x) => x.key === k)?.label ?? k}` }
  const rows = lib.rules.filter((r) => words.every((w) => plain(`${say(r.source)} ${r.sample} ${r.codes.join(' ')}`).includes(w)))
  return (
    <Section title="الگوهای اتصال" hint="هر اتصالی که در یک پیمان تأیید شود اینجا می‌ماند و پیمان بعدی همان را برای ردیف‌های هم‌خانواده، با قطر و ضخامت خودش، پیشنهاد می‌دهد.">
      {lib.rules.length === 0 ? <Empty>هنوز الگویی نیست. با تأیید اتصال‌ها در «اتصال صورتجلسه‌ها به فهرست‌بها» ساخته می‌شود.</Empty> : <>
        <div className="pl-filter"><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="جستجو" aria-label="جستجوی الگو" style={{ width: 230 }} /></div>
        {rows.slice(0, 200).map((r) => <div key={r.id} className="pl-line"><div><b>{say(r.source)}</b><small>{r.sample} · {r.codes.slice(0, 4).join('، ')}{r.codes.length > 4 ? '…' : ''}</small></div><div><small>{fa(r.used)} بار تأیید شده{r.perLine ? ' · ضریب از مقدار هر پیمان' : ''}</small>{lib.editor && <button className="im-btn im-btn-sm" aria-label="حذف الگو" onClick={() => { if (window.confirm('این الگو حذف شود؟ اتصال‌های پروژه‌ها باقی می‌مانند.')) void lib.removeRule(r.id) }}><Trash2 size={12} /></button>}</div></div>)}
        {rows.length > 200 && <p className="im-helper">{fa(rows.length - 200)} الگوی دیگر؛ جستجو کنید.</p>}</>}
    </Section>
  )
}
