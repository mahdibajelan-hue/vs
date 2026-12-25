import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ArrowRight, ArrowUpRight, Check, ChevronDown, ChevronUp, Circle, Cloud, Info, MessageSquareQuote, Slash, Spline, Strikethrough, TextCursorInput, Type, Underline, Undo2, Download, Eye, EyeOff, GitCompareArrows, Hand, Highlighter, Loader2, Maximize, MessageSquarePlus, Minus, MousePointer2, PanelLeft, PanelRight, PenLine, Plus, Printer, Search, Square, StickyNote, X, type LucideIcon } from 'lucide-react'
import { useAuthStore } from '../../../store/useAuthStore'
import { canonDiscipline } from '../../engineering/lib/disciplines'
import { fa } from '../../execution/components/common'
import { RESULT_COLOR, RESULT_FA } from '../../execution/epcTypes'
import { useEpcStore } from '../../execution/store/useEpcStore'
import { useMasterDataStore } from '../../masterdata/store/useMasterDataStore'
import type { BdComment } from '../bdFlow'
import { useBdStore } from '../useBdStore'
import { CommentList, Composer, Txt, type Pending } from './CommentPanel'
import { langOf } from './faText'
import { CompareView } from './CompareView'
import { typeOf } from './library'
import { OutPanel } from './OutPanel'
import type { OutCtx } from './outputs'
import { RoundPanel } from './RoundPanel'
import { PdfView, selectionOn, type PdfViewHandle, type Tool } from './PdfView'
import { hitsIn, findPlace, isLocked, openPdf, pageText, wordsIn, type Hit, type Pdf } from './pdf'
import { boundsOf, byPlace, countOf, filterComments, labelsOf, NO_FILTER, isLive, ON_TEXT, ONE_CLICK, roundGeom, STATUS, type CFilter, type Geom, type Shape } from './reviewCore'
import type { Mark } from './MarkLayer'
import 'pdfjs-dist/web/pdf_viewer.css'
import '../../issues/issues.css'
import './review.css'
import { W, isDetail, streamDocs } from '../words'
import { OpinionPanel } from '../opinions/OpinionPanel'

const TOOLS: { k: Tool; label: string; icon: LucideIcon; key: string }[] = [
  { k: 'select', label: 'انتخاب متن', icon: MousePointer2, key: 'v' }, { k: 'hand', label: 'جابه‌جایی صفحه', icon: Hand, key: 'h' },
]
/** the markings, in the groups the toolbar shows; `d` is the short name under the icon */
const MARKS: { k: Shape; d: string; label: string; icon: LucideIcon; key?: string; gap?: boolean }[] = [
  { k: 'point', d: 'نقطه', label: 'کامنت روی یک نقطه', icon: MessageSquarePlus, key: 'c' }, { k: 'note', d: 'یادداشت', label: 'یادداشت', icon: StickyNote, key: 'n' }, { k: 'callout', d: 'توضیح', label: 'کادر توضیح با پیکان: از محل ایراد تا جای کادر بکشید', icon: MessageSquareQuote, key: 'k' }, { k: 'text', d: 'متن', label: 'نوشتن متن روی صفحه', icon: Type, key: 't' },
  { k: 'highlight', d: 'هایلایت', label: 'هایلایت محدوده', icon: Highlighter, key: 'l', gap: true }, { k: 'underline', d: 'زیرخط', label: 'زیرخط: روی متن بکشید', icon: Underline, key: 'u' }, { k: 'strike', d: 'خط‌خورده', label: 'خط زدن متن: روی متن بکشید', icon: Strikethrough, key: 's' }, { k: 'squiggle', d: 'موج‌دار', label: 'خط موج‌دار: روی متن بکشید', icon: Spline, key: 'w' }, { k: 'caret', d: 'درج', label: 'درج متن: روی محل افتاده بزنید', icon: TextCursorInput, key: 'i' },
  { k: 'cloud', d: 'ابر', label: 'ابر اصلاحی', icon: Cloud, key: 'q', gap: true }, { k: 'box', d: 'کادر', label: 'کادر', icon: Square, key: 'r' }, { k: 'ellipse', d: 'بیضی', label: 'بیضی', icon: Circle, key: 'o' }, { k: 'arrow', d: 'فلش', label: 'فلش', icon: ArrowUpRight, key: 'a' }, { k: 'line', d: 'خط', label: 'خط', icon: Slash, key: 'd' }, { k: 'pen', d: 'قلم', label: 'قلم آزاد', icon: PenLine, key: 'p' },
  { k: 'check', d: 'چک', label: 'چک‌مارک: با هر کلیک ثبت می‌شود و داخلی می‌ماند', icon: Check, key: 'y', gap: true }, { k: 'cross', d: 'ضربدر', label: 'ضربدر روی مورد نادرست', icon: X, key: 'x' },
]
const ACCENT = { ['--im-accent' as string]: '#0d9488' }
const isPdf = (n: string | null | undefined) => !!n && /\.pdf$/i.test(n)
/** a small area round a point, to read the words beside it */
const around = (c: BdComment): Geom => { const [x, y] = c.shape === 'arrow' || c.shape === 'line' ? c.geom![c.geom!.length - 1] : c.geom![0]; return [[x - 0.045, y - 0.03], [x + 0.045, y + 0.04]] }
const narrow = () => window.innerWidth < 900

/**
 * The review desk: pages on one side, the document in the middle, its comments on the other. The PDF is the basis of the
 * review for every kind of document; its Word, Excel or DWG source is kept beside it.
 */
export function ReviewDesk({ projectId, cycleId, commentId, compare, today }: { projectId: string; cycleId: string; commentId?: string; compare?: boolean; today: string }) {
  const { comments, transmittals, reviewers, places, canApprove, fileUrl, openReview, cstep, step } = useBdStore()
  const uid = useAuthStore((s) => s.profile?.id)
  const doc = useEpcStore((s) => streamDocs(s).find((d) => d.cycles.some((c) => c.id === cycleId)))
  const cycles = useMemo(() => (doc?.cycles ?? []).filter((c) => c.result !== 'withdrawn' || c.id === cycleId).sort((a, b) => b.seq - a.seq), [doc, cycleId])
  const cycle = cycles.find((c) => c.id === cycleId), t = transmittals.find((x) => x.id === cycle?.transmittalId)
  const project = useMasterDataStore((s) => s.projects.find((p) => p.id === projectId)?.officialName ?? '')

  const roots = useMemo(() => comments.filter((c) => c.docId === doc?.id && !c.parentId), [comments, doc?.id])
  const replies = useMemo(() => { const m = new Map<string, BdComment[]>(); for (const c of comments) if (c.parentId && c.docId === doc?.id) m.set(c.parentId, [...(m.get(c.parentId) ?? []), c]); return m }, [comments, doc?.id])
  const names = useMemo(() => labelsOf(roots), [roots])
  const [filter, setFilter] = useState<CFilter>(NO_FILTER)
  const [active, setActive] = useState<string | null>(commentId ?? null)
  const [tab, setTab] = useState<'comments' | 'round' | 'out'>('comments')
  const [side, setSide] = useState(!narrow()), [panel, setPanel] = useState(true), [layer, setLayer] = useState(true)
  const [tool, setTool] = useState<Tool>('select')
  const [pending, setPending] = useState<Pending | null>(null), [edit, setEdit] = useState<BdComment | null>(null), [writeOpen, setWriteOpen] = useState(false), [start, setStart] = useState(''), [versus, setVersus] = useState(!!compare)
  const [page, setPage] = useState(1), [zoom, setZoom] = useState(1)
  const [sel, setSel] = useState<ReturnType<typeof selectionOn>>(null)
  const view = useRef<PdfViewHandle>(null), root = useRef<HTMLDivElement>(null), stage = useRef<HTMLDivElement>(null)

  const mine = canApprove || reviewers.some((r) => r.cycleId === cycleId && r.userId === uid)
  const writing = !!t && cycle?.result === 'pending' && (t.status === 'issued' || t.status === 'received') && mine
  /** the desk never just hides its tools: it says why no comment can be placed, and what to do */
  const locked = !cycle || writing ? '' : !mine ? W('کامنت تازه را کارفرما یا کارشناسِ معرفی‌شده برای این ارسال می‌گذارد؛ شما می‌توانید کامنت‌ها را ببینید و پاسخ دهید.')
    : !t ? 'این ارسال بدون ترانسمیتال ثبت شده است؛ کامنت روی مدرکی گذاشته می‌شود که با ترانسمیتال رسیده باشد.'
    : t.status !== 'issued' && t.status !== 'received' ? 'این ترانسمیتال پس گرفته یا پذیرفته نشده است؛ کامنت روی آن ثبت نمی‌شود.'
    : `وضعیت این ارسال «${RESULT_FA[cycle.result]}» ثبت شده است و کامنت تازه نمی‌پذیرد.`
  const reopen = !!locked && mine && canApprove && !!t && cycle?.result !== 'withdrawn' && cycle?.id === cycles[0]?.id && (t.status === 'issued' || t.status === 'received')
  const undo = async () => { if (!window.confirm('وضعیت ثبت‌شدهٔ این ارسال برداشته شود تا کامنت بگذارید؟ پس از پایان، وضعیت را دوباره ثبت کنید.')) return; const r = await step('ex_bd_review_undo', { p_cycle: cycleId }); if ('error' in r) setNote(r.error) }

  // ── where a comment stands in this revision: its own place, or the one a person confirmed for it here
  const here = useMemo(() => new Map(places.filter((x) => x.cycleId === cycleId).map((x) => [x.commentId, x])), [places, cycleId])
  const placeOf = useCallback((c: BdComment) => { const x = c.cycleId === cycleId ? c : here.get(c.id); return x?.page && x.shape && x.geom ? { page: x.page, shape: x.shape, geom: x.geom } : null }, [here, cycleId])
  const seqOf = (id: string) => cycles.find((c) => c.id === id)?.seq ?? 0
  const mayPlace = !!cycle && (canApprove || reviewers.some((r) => r.cycleId === cycleId && r.userId === uid))
  const unplaced = roots.filter((c) => isLive(c.status) && c.page && c.cycleId !== cycleId && seqOf(c.cycleId) < (cycle?.seq ?? 0) && !here.has(c.id)).sort(byPlace)
  const [moving, setMoving] = useState<{ c: BdComment; page: number; shape: Shape; geom: Geom; found: boolean | null } | null>(null), [moveErr, setMoveErr] = useState('')

  // ── the file
  const [pdf, setPdf] = useState<Pdf | null>(null), [part, setPart] = useState(0), [bad, setBad] = useState('')
  const path = cycle?.filePath, pdfFile = isPdf(cycle?.fileName) || isPdf(path)
  useEffect(() => {
    setPdf(null); setBad(''); setPart(0); setPage(1)
    if (!path) { setBad('برای این ارسال فایلی بارگذاری نشده است.'); return }
    if (!pdfFile) { setBad('فایل این ارسال PDF نیست و در اینجا نمایش داده نمی‌شود؛ کامنت‌ها کنار صفحه در دسترس‌اند.'); return }
    let live = true, close: (() => void) | null = null
    void (async () => {
      const url = await fileUrl(path); if (!live) return
      if (!url) { setBad('پیوند فایل ساخته نشد؛ اتصال را بررسی کنید.'); return }
      const o = openPdf(url, (x) => live && setPart(x)); close = o.close
      try { const d = await o.ready; if (live) setPdf(d) } catch (e) { if (live) setBad(isLocked(e) ? 'این PDF رمز دارد؛ نسخهٔ بدون رمز آن باید ارسال شود.' : 'فایل باز نشد؛ ممکن است آسیب دیده باشد یا اتصال قطع باشد.') }
    })()
    return () => { live = false; close?.() }
  }, [path, pdfFile, fileUrl])

  // ── markings of the comments shown in the list, page by page
  const shown = useMemo(() => filterComments(roots, replies, filter, uid), [roots, replies, filter, uid])
  const marks = useMemo(() => {
    const m = new Map<number, Mark[]>()
    if (!layer) return m
    for (const c of shown) { const at = placeOf(c); if (at && c.id !== (pending ? edit?.id : null) && c.id !== moving?.c.id) m.set(at.page, [...(m.get(at.page) ?? []), { id: c.id, label: names.get(c.id) ?? '', shape: at.shape, geom: at.geom, color: at.shape === 'check' ? '#16a34a' : STATUS[c.status].color, text: at.shape === 'text' || at.shape === 'callout' ? c.body : undefined, solid: c.mandatory, faded: c.status === 'closed' || c.status === 'waived' || c.status === 'merged' || c.status === 'dropped', title: c.body.slice(0, 160) }]) }
    return m
  }, [shown, layer, placeOf, names, pending, edit, moving])
  const perPage = useMemo(() => { const m = new Map<number, number>(); for (const c of roots) { const at = placeOf(c); if (at && c.status !== 'merged' && c.status !== 'dropped') m.set(at.page, (m.get(at.page) ?? 0) + 1) } return m }, [roots, placeOf])

  const pick = useCallback((c: BdComment | null) => {
    setActive(c?.id ?? null); if (!c) return
    const at = placeOf(c); if (at) view.current?.goTo(at.page, boundsOf(at.geom))
  }, [placeOf])
  const onPin = useCallback((id: string) => { setActive(id); setTab('comments'); setPanel(true); setFilter((f) => f) }, [])
  // a comment asked for by its link is shown as soon as the pages are there
  const asked = useRef(commentId)
  useEffect(() => { if (!pdf || !asked.current) return; const c = roots.find((x) => x.id === asked.current); asked.current = undefined; if (c) setTimeout(() => pick(c), 350) }, [pdf, roots, pick])

  const begin = useCallback((x: Pending) => { setPending(x); setWriteOpen(true); setTab('comments'); setPanel(true) }, [])
  const onDraw = useCallback((n: number, shape: Shape, geom: Geom, quote = '') => {
    if (shape === 'check' && !moving) { void cstep('ex_bd_comment_save', { p_cycle: cycleId, p_id: null, p: { body: 'بررسی شد؛ مورد تأیید است.', page: n, shape, geom, kind: 'other', mandatory: false, priority: 'low', lang: 'fa' } }).then((r) => { if ('error' in r) setNote(r.error) }); return }
    setTool('select')
    if (moving) { setMoving({ ...moving, page: n, shape, geom, found: true }); return }
    begin({ page: n, shape, geom, quote })
    // the words under the marking stay with the comment
    if (pdf && !(quote && langOf(quote) === 'en') && !ONE_CLICK.includes(shape) && !['arrow', 'line', 'callout', 'text'].includes(shape)) void pageText(pdf, n).then((x) => { const q = wordsIn(x, boundsOf(geom)); if (q) setPending((p) => (p && p.geom === geom ? { ...p, quote: q } : p)) }, () => undefined)
  }, [pdf, begin, moving, cstep, cycleId])
  /** proposes the place of an earlier comment: beside the same words when they are found, else where it was; nothing is kept before a person confirms */
  const propose = async (c: BdComment) => {
    if (!pdf || !c.page || !c.shape || !c.geom) return
    setMoveErr(''); setTab('comments')
    const at = { c, page: Math.min(c.page, pdf.numPages), shape: c.shape, geom: c.geom }
    setMoving({ ...at, found: null }); view.current?.goTo(at.page, boundsOf(at.geom))
    let words = c.quote
    if (!words) {
      // comments without a quote: read the words under them in the revision they were made on
      const old = cycles.find((x) => x.id === c.cycleId)?.filePath, url = old && isPdf(old) ? await fileUrl(old) : null
      if (url) { const o = openPdf(url); try { words = wordsIn(await pageText(await o.ready, c.page), boundsOf(ONE_CLICK.includes(c.shape) || ['arrow', 'line', 'callout'].includes(c.shape) ? around(c) : c.geom)) } catch { /* the old file is not there: the old place is proposed */ } o.close() }
    }
    const best = words ? await findPlace(pdf, words, c.page, boundsOf(c.geom)) : null
    setMoving((m) => { if (m?.c.id !== c.id || m.found !== null) return m; if (!best) return { ...m, found: false }; return { ...m, found: true, page: best.page, geom: roundGeom(c.geom!.map(([x, y]) => [x + best.dx, y + best.dy])) } })
    if (best) view.current?.goTo(best.page, { ...boundsOf(c.geom), x: boundsOf(c.geom).x + best.dx, y: boundsOf(c.geom).y + best.dy })
  }
  const settle = async (state: 'placed' | 'gone') => {
    if (!moving) return
    const r = await cstep('ex_bd_comment_place', { p_id: moving.c.id, p_cycle: cycleId, p_state: state, p_page: state === 'placed' ? moving.page : null, p_shape: state === 'placed' ? moving.shape : null, p_geom: state === 'placed' ? moving.geom : null })
    if ('error' in r) { setMoveErr(r.error); return }
    const next = unplaced.find((c) => c.id !== moving.c.id)
    setMoving(null); setTool('select'); if (next) void propose(next)
  }
  const done = (id: string | null) => { setPending(null); setEdit(null); setWriteOpen(false); setStart(''); if (id) setActive(id) }
  const leaving = () => (writeOpen ? window.confirm('کامنت ثبت‌نشده کنار گذاشته شود؟') : true)
  const exit = () => { if (leaving()) openReview(null) }
  const go = (id: string) => { if (id !== cycleId && leaving()) { done(null); setActive(null); openReview({ cycleId: id }) } }

  // ── selected text → highlight
  useEffect(() => {
    if (!writing) return
    const onText = ON_TEXT.includes(tool as Shape) ? tool as Shape : null
    let from: { page: HTMLElement; x: number; y: number } | null = null
    const down = (e: PointerEvent) => { const page = (e.target as HTMLElement).closest?.<HTMLElement>('.rv-page'); from = onText && page && e.button === 0 ? { page, x: e.clientX, y: e.clientY } : null }
    const f = (e: PointerEvent) => {
      if (tool === 'select') { setSel(selectionOn(stage.current)); return }
      if (!onText || !from) return
      const s = selectionOn(stage.current), a = from; from = null
      const r = a.page.getBoundingClientRect()
      // the browser may select words far from the pointer; only the lines the pointer went over are taken
      const [top, end] = [Math.min(a.y, e.clientY) - 6, Math.max(a.y, e.clientY) + 6], over = s ? s.geom.flatMap((g, i): Geom => (i % 2 === 0 && s.geom[i + 1] && g[1] * r.height + r.top < end && s.geom[i + 1][1] * r.height + r.top > top ? [g, s.geom[i + 1]] : [])) : []
      if (s) window.getSelection()?.removeAllRanges()
      if (s && over.length) { onDraw(s.page, onText, over, over.length === s.geom.length ? s.text : ''); return }
      // a scanned page has no text to select: the line drawn by the pointer is taken
      if (Math.abs(e.clientX - a.x) < 12) return
      const y1 = Math.max(a.y, e.clientY), y0 = Math.min(Math.min(a.y, e.clientY), y1 - 14), at = (x: number, y: number): [number, number] => [(x - r.left) / r.width, (y - r.top) / r.height]
      onDraw(Number(a.page.dataset.page), onText, roundGeom([at(Math.min(a.x, e.clientX), y0), at(Math.max(a.x, e.clientX), y1)]))
    }
    const up = (e: PointerEvent) => { setTimeout(() => f(e), 0) }, clear = () => { if (window.getSelection()?.isCollapsed) setSel(null) }
    document.addEventListener('pointerdown', down); document.addEventListener('pointerup', up); document.addEventListener('selectionchange', clear)
    return () => { document.removeEventListener('pointerdown', down); document.removeEventListener('pointerup', up); document.removeEventListener('selectionchange', clear) }
  }, [writing, tool, onDraw])

  // ── search in the document
  const [find, setFind] = useState(false), [q, setQ] = useState(''), [hits, setHits] = useState<Hit[]>([]), [at, setAt] = useState(0), [scanned, setScanned] = useState(0)
  useEffect(() => {
    setHits([]); setAt(0); setScanned(0)
    if (!pdf || q.trim().length < 2) return
    let live = true
    const timer = setTimeout(async () => {
      let all: Hit[] = [], first = true
      for (let from = 1; from <= pdf.numPages && live && all.length < 2000; from += 12) {
        const got = await Promise.all(Array.from({ length: Math.min(12, pdf.numPages - from + 1) }, (_, i) => pageText(pdf, from + i).then((x) => hitsIn(x, from + i, q), () => [])))
        if (!live) return
        const more = got.flat(); all = [...all, ...more]; setScanned(Math.min(pdf.numPages, from + 11))
        if (more.length) { setHits(all); if (first) { first = false; view.current?.goTo(all[0].page, all[0].boxes[0]) } }
      }
    }, 260)
    return () => { live = false; clearTimeout(timer) }
  }, [pdf, q])
  const jump = (d: number) => { if (!hits.length) return; const n = (at + d + hits.length) % hits.length; setAt(n); view.current?.goTo(hits[n].page, hits[n].boxes[0]) }

  // ── keys
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement).closest?.('input, textarea, select')
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyF') { e.preventDefault(); setFind(true); setTimeout(() => document.getElementById('rv-find')?.focus(), 0); return }
      if (e.key === 'Escape') { if (tool !== 'select') setTool('select'); else if (find) { setFind(false); setQ('') } else if (pending && !typing) done(null); return }
      if (typing || e.ctrlKey || e.metaKey || e.altKey) return
      if (e.key === '+' || e.key === '=') view.current?.step(1)
      else if (e.key === '-') view.current?.step(-1)
      else if (e.key === '0') view.current?.setZoom('page')
      else if (e.key === 'PageDown' || e.key === 'PageUp') { e.preventDefault(); view.current?.goTo(Math.min(pdf?.numPages ?? 1, Math.max(1, page + (e.key === 'PageDown' ? 1 : -1)))) }
      else { const k = TOOLS.find((x) => e.code === `Key${x.key.toUpperCase()}`); if (k) setTool(k.k); const m = MARKS.find((x) => x.key && e.code === `Key${x.key.toUpperCase()}`); if (m && pdf && (writing || moving)) setTool(m.k) }
    }
    window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f)
  })
  useEffect(() => { const o = document.body.style.overflow; document.body.style.overflow = 'hidden'; return () => { document.body.style.overflow = o } }, [])

  // ── output
  const [out, setOut] = useState(false), [making, setMaking] = useState(''), [note, setNote] = useState('')
  const make = async (print: boolean, withTable: boolean) => {
    if (!cycle || !doc || !path) return
    setOut(false); setMaking('در حال ساخت PDF…'); setNote('')
    const win = print ? window.open('', '_blank') : null
    try {
      const { markedOf, saveFile } = await import('./outputs'), mine = shown.filter((c) => c.cycleId === cycleId || placeOf(c))
      const data = await markedOf({ projectId, doc, cycle, replies, project, today, tr: t, placeOf, fileUrl }, mine, 'fa', withTable)
      if (win) win.location.href = URL.createObjectURL(new Blob([data as BlobPart], { type: 'application/pdf' }))
      else saveFile(data as BlobPart, `${doc.docNo}_Rev${cycle.rev}_comments.pdf`, 'application/pdf')
    } catch (e) { win?.close(); setNote(e instanceof Error ? e.message : 'ساخت فایل ناموفق بود.') }
    setMaking('')
  }

  const marksOf = useCallback((n: number, oldCycle: string, oldPage: number) => roots.flatMap((c) => { const now = placeOf(c); return now ? (now.page === n ? [boundsOf(now.geom)] : []) : c.cycleId === oldCycle && c.page === oldPage && c.geom ? [boundsOf(c.geom)] : [] }), [roots, placeOf])
  const ctx: OutCtx | null = doc && cycle ? { projectId, doc, cycle, replies, project, today, tr: t, placeOf, fileUrl } : null
  if (!doc || !cycle || !ctx) return createPortal(<div className="im-root rv-root" style={ACCENT} dir="rtl"><div className="rv-msg"><p>این ارسال پیدا نشد؛ شاید فهرست تغییر کرده باشد.</p><button type="button" className="im-btn im-btn-ghost" onClick={() => openReview(null)}>بازگشت</button></div></div>, document.body)
  const n = countOf(roots, today), pages = pdf?.numPages ?? 0
  const Tb = ({ i: I, l, on, a, dis, k }: { i: LucideIcon; l: string; on?: boolean; a: () => void; dis?: boolean; k?: string }) => <button type="button" className={`rv-tb${on ? ' on' : ''}`} title={k ? `${l} (${k})` : l} aria-label={l} aria-pressed={on} disabled={dis} onClick={a}><I size={17} aria-hidden /></button>
  return createPortal(
    <div ref={root} className="im-root rv-root" style={ACCENT} dir="rtl" role="dialog" aria-modal="true" aria-label={`بازبینی ${doc.docNo}`}>
      <header className="rv-top">
        <button type="button" className="rv-back" onClick={exit}><ArrowRight size={17} aria-hidden /><span>بازگشت</span></button>
        <div className="rv-title"><b dir="ltr">{doc.docNo}</b><span title={doc.title}>{doc.title}</span></div>
        <select className="rv-rev" value={cycleId} aria-label="ویرایش مدرک" onChange={(e) => go(e.target.value)}>{cycles.map((c) => <option key={c.id} value={c.id}>Rev {c.rev} · {c.result === 'pending' ? 'در بررسی' : RESULT_FA[c.result].replace(/\s*\(.*/, '')}</option>)}</select>
        <span className="rv-state" style={{ ['--c' as string]: RESULT_COLOR[cycle.result] }}>{cycle.result === 'pending' ? W('در بررسی کارفرما') : RESULT_FA[cycle.result]}</span>
        <div className="rv-out">
          <button type="button" className="im-btn im-btn-sm im-btn-ghost" aria-expanded={out} disabled={!pdf || !!making} onClick={() => setOut(!out)}>{making ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} aria-hidden />} <span>{making || 'خروجی'}</span></button>
          {out && <div className="rv-menu" role="menu">
            <button type="button" role="menuitem" onClick={() => void make(false, true)}><Download size={14} aria-hidden /><span>PDF با نشانه‌ها و فهرست کامنت‌ها<small>همان کامنت‌هایی که اکنون در فهرست دیده می‌شوند</small></span></button>
            <button type="button" role="menuitem" onClick={() => void make(false, false)}><Download size={14} aria-hidden /><span>PDF فقط با نشانه‌ها</span></button>
            <button type="button" role="menuitem" onClick={() => void make(true, true)}><Printer size={14} aria-hidden /><span>چاپ مدرک با کامنت‌ها</span></button>
            <button type="button" role="menuitem" onClick={() => { setOut(false); void fileUrl(path!).then((u) => u && window.open(u, '_blank', 'noopener')) }}><Download size={14} aria-hidden /><span>PDF تمیز</span></button>
          </div>}
        </div>
      </header>

      <div className="rv-tools" role="toolbar" aria-label="ابزارهای بازبینی">
        <Tb i={PanelRight} l="فهرست صفحات" on={side} a={() => setSide(!side)} />
        <i />
        {TOOLS.map((x) => <Tb key={x.k} i={x.icon} l={x.label} k={x.key.toUpperCase()} on={tool === x.k} dis={!pdf} a={() => setTool(x.k)} />)}
        <i />
        <Tb i={Minus} l="کوچک‌نمایی" dis={!pdf} a={() => view.current?.step(-1)} />
        <select className="rv-zoom" value="" disabled={!pdf} aria-label="بزرگ‌نمایی" onChange={(e) => { const v = e.target.value; view.current?.setZoom(v === 'width' || v === 'page' ? v : Number(v)) }}><option value="">{fa(Math.round(zoom * 100))}٪</option><option value="width">هم‌عرض صفحه</option><option value="page">تمام صفحه</option>{[0.5, 0.75, 1, 1.5, 2, 4].map((z) => <option key={z} value={z}>{fa(z * 100)}٪</option>)}</select>
        <Tb i={Plus} l="بزرگ‌نمایی" dis={!pdf} a={() => view.current?.step(1)} />
        <i />
        <span className="rv-pages"><Tb i={ChevronUp} l="صفحهٔ قبل" dis={page <= 1} a={() => view.current?.goTo(page - 1)} /><PageBox page={page} pages={pages} onGo={(x) => view.current?.goTo(x)} /><Tb i={ChevronDown} l="صفحهٔ بعد" dis={page >= pages} a={() => view.current?.goTo(page + 1)} /></span>
        <i />
        <Tb i={Search} l="جست‌وجو در مدرک" k="Ctrl+F" on={find} dis={!pdf} a={() => { setFind(!find); if (find) setQ('') }} />
        <Tb i={layer ? Eye : EyeOff} l={layer ? 'پنهان کردن نشانه‌ها' : 'نمایش نشانه‌ها'} on={!layer} a={() => setLayer(!layer)} />
        {cycles.length > 1 && <Tb i={GitCompareArrows} l="مقایسه با ویرایش دیگر" on={versus} dis={!pdf} a={() => setVersus(!versus)} />}
        <Tb i={Maximize} l="تمام‌صفحه" a={() => { if (document.fullscreenElement) void document.exitFullscreen(); else void root.current?.requestFullscreen?.() }} />
        <span style={{ flex: 1 }} />
        <Tb i={PanelLeft} l="پنل کامنت‌ها" on={panel} a={() => setPanel(!panel)} />
      </div>
      {(writing || moving) && <div className="rv-marks" role="toolbar" aria-label="ابزارهای کامنت‌گذاری">{MARKS.map((x) => <button key={x.k} type="button" className={`${tool === x.k ? 'on' : ''}${x.gap ? ' gap' : ''}`} aria-pressed={tool === x.k} aria-label={x.label} title={x.key ? `${x.label} (${x.key.toUpperCase()})` : x.label} disabled={!pdf} onClick={() => setTool(tool === x.k ? 'select' : x.k)}><x.icon size={18} aria-hidden /><span>{x.d}</span></button>)}</div>}
      {locked && <div className="rv-locked" role="status"><Info size={15} aria-hidden /><span>{locked}</span>{reopen && <button type="button" className="im-btn im-btn-sm im-btn-ghost" onClick={() => void undo()}><Undo2 size={13} aria-hidden /> برداشتن وضعیت و کامنت‌گذاری</button>}</div>}
      {note && <p className="rv-err rv-strip" role="alert">{note}<button type="button" onClick={() => setNote('')} aria-label="بستن پیام"><X size={14} /></button></p>}

      <div className="rv-body">
        {side && pdf && <Thumbs pdf={pdf} page={page} marks={perPage} onGo={(x) => { view.current?.goTo(x); if (narrow()) setSide(false) }} />}
        <main ref={stage} className="rv-stage">
          {find && <div className="rv-find"><Search size={14} aria-hidden /><input id="rv-find" autoFocus dir="auto" value={q} placeholder="جست‌وجو در متن مدرک" aria-label="جست‌وجو در متن مدرک" onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') jump(e.shiftKey ? -1 : 1) }} /><span role="status">{q.trim().length < 2 ? '' : hits.length ? `${fa(at + 1)} از ${fa(hits.length)}` : scanned >= pages ? 'یافت نشد' : 'جست‌وجو…'}</span><Tb i={ChevronUp} l="مورد قبل" dis={!hits.length} a={() => jump(-1)} /><Tb i={ChevronDown} l="مورد بعد" dis={!hits.length} a={() => jump(1)} /><Tb i={X} l="بستن جست‌وجو" a={() => { setFind(false); setQ('') }} /></div>}
          {versus && pdf && <CompareView pdf={pdf} cycles={cycles} cycle={cycle} fileUrl={fileUrl} marksOf={marksOf} writing={!!writing} onClose={() => setVersus(false)} onComment={(n, a, words) => { setVersus(false); begin({ page: n, shape: 'cloud', geom: roundGeom([[a.x, a.y], [a.x + a.w, a.y + a.h]]), quote: words }); setTimeout(() => view.current?.goTo(n, a), 60) }} />}
          {pdf ? <PdfView ref={view} pdf={pdf} tool={tool} marks={marks} active={active} hits={hits} hitAt={at} pending={moving ?? pending} onPick={onPin} onDraw={onDraw} onPage={setPage} onZoom={setZoom} />
            : <div className="rv-msg">{bad ? <><p>{bad}</p>{path && <button type="button" className="im-btn im-btn-ghost" onClick={() => void fileUrl(path).then((u) => u && window.open(u, '_blank', 'noopener'))}>دریافت فایل</button>}</> : <><Loader2 size={22} className="animate-spin" aria-hidden /><p role="status">در حال باز کردن مدرک{part > 0 ? ` · ${fa(Math.round(part * 100))}٪` : '…'}</p></>}</div>}
          {moving && <div className="rv-placebar" role="region" aria-label="تعیین محل کامنت">
            <Txt t={`${names.get(moving.c.id)} — ${moving.c.body}`} className="is-short" />
            <p>{moving.found === null ? <><Loader2 size={12} className="animate-spin" style={{ display: 'inline' }} aria-hidden /> در حال یافتن محل متناظر…</> : moving.found ? `محل پیشنهادی در صفحهٔ ${fa(moving.page)} با خط‌چین نشان داده شده است؛ درست بودن آن را بررسی کنید.` : '⚠ متن زیر این کامنت در ویرایش تازه با اطمینان پیدا نشد؛ محل قبلی با خط‌چین نشان داده شده و ممکن است درست نباشد.'}</p>
            <div className="rv-line"><button type="button" className="im-btn im-btn-sm rv-main" disabled={moving.found === null} onClick={() => void settle('placed')}>همین محل درست است</button><button type="button" className="im-btn im-btn-sm im-btn-ghost" onClick={() => setTool(moving.shape)}>تعیین محل دیگر</button><button type="button" className="im-btn im-btn-sm im-btn-ghost" onClick={() => void settle('gone')}>در این ویرایش وجود ندارد</button><span style={{ flex: 1 }} /><button type="button" className="im-btn im-btn-sm im-btn-ghost" onClick={() => { setMoving(null); setTool('select') }}>بعداً</button></div>
            {moveErr && <p className="rv-err" role="alert">{moveErr}</p>}
          </div>}
          {sel && writing && !moving && <div className="rv-selbtn" role="toolbar" aria-label="نشانه‌گذاری متن انتخاب‌شده" style={{ left: Math.min(window.innerWidth - 330, Math.max(8, sel.at.x - 150)), top: Math.min(window.innerHeight - 60, sel.at.y + 8) }} onPointerDown={(e) => e.preventDefault()}>
            {([['highlight', 'هایلایت', Highlighter], ['underline', 'زیرخط', Underline], ['strike', 'خط‌خورده', Strikethrough], ['squiggle', 'موج‌دار', Spline]] as [Shape, string, LucideIcon][]).map(([k, d, I]) => <button key={k} type="button" onClick={() => { onDraw(sel.page, k, sel.geom, sel.text); window.getSelection()?.removeAllRanges(); setSel(null) }}><I size={14} aria-hidden /> {d}</button>)}</div>}
        </main>
        {panel && <aside className="rv-side" aria-label="کامنت‌ها و بازبینی">
          <div className="rv-tabs" role="tablist"><button type="button" role="tab" aria-selected={tab === 'comments'} onClick={() => setTab('comments')}>کامنت‌ها <em>{fa(n.total)}</em></button><button type="button" role="tab" aria-selected={tab === 'round'} onClick={() => setTab('round')}>دور بازبینی{n.mandatoryOpen > 0 && <em className="is-bad" title="کامنت الزامی باز">{fa(n.mandatoryOpen)}</em>}</button><button type="button" role="tab" aria-selected={tab === 'out'} onClick={() => setTab('out')}>نامه و خروجی</button><button type="button" className="rv-x rv-closeside" aria-label="بستن پنل" onClick={() => setPanel(false)}><X size={16} /></button></div>
          {isDetail() && tab === 'comments' && <OpinionPanel doc={doc} cycleId={cycleId} page={pdf ? page : null} />}
          {tab === 'comments' ? <>
            {writeOpen ? <Composer key={edit?.id ?? `new${start}`} projectId={projectId} cycleId={cycleId} discipline={reviewers.find((r) => r.cycleId === cycleId && r.userId === uid)?.discipline || canonDiscipline(doc.discipline, doc.docNo)} pending={pending} edit={edit} start={start} docType={typeOf(doc.docNo, doc.title)} onDropPlace={() => { setPending(null); setEdit((x) => (x ? { ...x, page: null, shape: null, geom: null, quote: '' } : x)) }} onDone={done} />
              : writing && !moving && <button type="button" className="rv-new" onClick={() => setWriteOpen(true)}><Plus size={14} aria-hidden /> کامنت دربارهٔ کل مدرک</button>}
            {mayPlace && pdf && unplaced.length > 0 && !moving && !writeOpen && <div className="rv-carry"><span>{fa(unplaced.length)} کامنت باز از ویرایش‌های قبلی، در Rev {cycle.rev} هنوز محل تأییدشده ندارد.</span><button type="button" className="im-btn im-btn-sm im-btn-ghost" onClick={() => void propose(unplaced[0])}>بررسی محل‌ها</button></div>}
            <CommentList projectId={projectId} cycleId={cycleId} revOf={(id) => cycles.find((c) => c.id === id)?.rev ?? '—'} roots={roots} replies={replies} names={names} active={active} today={today} writing={!!writing} filter={filter} onFilter={setFilter}
              placeHere={here} onPlace={mayPlace && pdf ? (c) => void propose(c) : undefined} onPick={(c) => pick(c)} onEdit={(c) => { setEdit(c); setPending(null); setWriteOpen(true) }} />
          </> : tab === 'out' ? <OutPanel ctx={ctx} projectId={projectId} roots={roots} names={names} /> : <RoundPanel projectId={projectId} doc={doc} cycle={cycle} t={t} roots={roots} replies={replies} names={names} today={today} onPick={(c) => { setTab('comments'); pick(c) }} onIssue={(x) => { if (!writing || writeOpen) return; setStart(x); setPending(null); setWriteOpen(true); setTab('comments') }} />}
        </aside>}
      </div>
    </div>, document.body)
}

function PageBox({ page, pages, onGo }: { page: number; pages: number; onGo: (n: number) => void }) {
  const [v, setV] = useState<string | null>(null)
  const send = () => { const n = Number((v ?? '').replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))); if (n >= 1 && n <= pages) onGo(Math.round(n)); setV(null) }
  return <span className="rv-pagebox"><input inputMode="numeric" value={v ?? fa(page)} aria-label="شمارهٔ صفحه" onFocus={(e) => e.target.select()} onChange={(e) => setV(e.target.value)} onBlur={() => v != null && send()} onKeyDown={(e) => { if (e.key === 'Enter') { send(); e.currentTarget.blur() } }} /> از {fa(pages)}</span>
}

function Thumbs({ pdf, page, marks, onGo }: { pdf: Pdf; page: number; marks: Map<number, number>; onGo: (n: number) => void }) {
  const ref = useRef<HTMLElement>(null)
  useEffect(() => { ref.current?.querySelector(`[data-t="${page}"]`)?.scrollIntoView({ block: 'nearest' }) }, [page])
  return <nav ref={ref} className="rv-thumbs" aria-label="فهرست صفحات">{Array.from({ length: pdf.numPages }, (_, i) => <Thumb key={i} pdf={pdf} n={i + 1} on={page === i + 1} marks={marks.get(i + 1) ?? 0} onGo={onGo} />)}</nav>
}
function Thumb({ pdf, n, on, marks, onGo }: { pdf: Pdf; n: number; on: boolean; marks: number; onGo: (n: number) => void }) {
  const ref = useRef<HTMLButtonElement>(null), cv = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    let drawn = false, live = true
    const o = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting || drawn) return
      drawn = true
      void (async () => { const p = await pdf.getPage(n), v1 = p.getViewport({ scale: 1 }), vp = p.getViewport({ scale: 220 / Math.max(v1.width, v1.height * 0.75) }), c = cv.current; if (!live || !c) return; c.width = vp.width; c.height = vp.height; await p.render({ canvas: c, viewport: vp }).promise })().catch(() => undefined)
    }, { root: ref.current?.closest('nav'), rootMargin: '300px' })
    if (ref.current) o.observe(ref.current)
    return () => { live = false; o.disconnect() }
  }, [pdf, n])
  return <button ref={ref} type="button" data-t={n} className={on ? 'on' : ''} aria-current={on ? 'page' : undefined} aria-label={`صفحهٔ ${fa(n)}${marks ? `، ${fa(marks)} کامنت` : ''}`} onClick={() => onGo(n)}><canvas ref={cv} width={120} height={160} /><span>{fa(n)}{marks > 0 && <em>{fa(marks)}</em>}</span></button>
}
