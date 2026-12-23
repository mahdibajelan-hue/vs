import { useEffect, useRef, useState } from 'react'
import { FileDiff, Loader2 } from 'lucide-react'
import { sealedPdf } from '../../../lib/esign'
import type { PageDiff } from './labCore'

const fa = (n: number | string) => String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d])
interface Res { n: number; state: 'same' | 'changed' | 'missing' | 'extra'; diff?: PageDiff; mine?: string; ours?: string; words?: string[] }

/** the words of a page that stand only on one side */
const onlyIn = (a: string, b: string) => { const left = new Map<string, number>(); for (const w of b.split(' ')) left.set(w, (left.get(w) ?? 0) + 1); return a.split(' ').filter((w) => { const n = left.get(w) ?? 0; if (n) left.set(w, n - 1); return !n && w.length > 1 }) }

/** «مقایسهٔ صفحه‌به‌صفحه»: the paper in hand against the registered file, for whoever may see the document */
export function ComparePages({ documentId, file }: { documentId: string; file: File | null }) {
  const [busy, setBusy] = useState(''), [err, setErr] = useState(''), [res, setRes] = useState<Res[] | null>(null), [open, setOpen] = useState<number | null>(null), ref = useRef<HTMLInputElement>(null)
  useEffect(() => { setRes(null); setOpen(null) }, [documentId])
  const run = async (f: File | undefined | null) => {
    if (!f) return
    setBusy('در حال باز کردن…'); setErr(''); setRes(null); setOpen(null)
    try {
      const [{ grayOf, pageDiff }, { openPaper }] = await Promise.all([import('./labCore'), import('./labFile')])
      const ours = await openPaper(await (await fetch(await sealedPdf(documentId))).blob()), mine = await openPaper(f), out: Res[] = [], W = 900
      const fit = (p: { data: Uint8ClampedArray; width: number; height: number }, h: number) => { const a = document.createElement('canvas'); a.width = p.width; a.height = p.height; a.getContext('2d')!.putImageData(new ImageData(p.data as Uint8ClampedArray<ArrayBuffer>, p.width, p.height), 0, 0); const c = document.createElement('canvas'); c.width = W; c.height = h; const g = c.getContext('2d', { willReadFrequently: true })!; g.fillStyle = '#fff'; g.fillRect(0, 0, W, h); g.imageSmoothingQuality = 'high'; g.drawImage(a, 0, 0, W, h); return c }
      try {
        for (let n = 1; n <= Math.max(ours.pages, mine.pages); n++) {
          setBusy(`صفحهٔ ${fa(n)} از ${fa(Math.max(ours.pages, mine.pages))}`); await new Promise((r) => setTimeout(r, 0))
          if (n > ours.pages) { out.push({ n, state: 'extra' }); continue }
          if (n > mine.pages) { if (mine.pdf) out.push({ n, state: 'missing' }); continue }
          const a = await ours.page(n, 110), h = Math.round((W * a.height) / a.width), ca = fit(a, h), cb = fit(await mine.page(n, 110), h), px = (c: HTMLCanvasElement) => grayOf({ data: c.getContext('2d')!.getImageData(0, 0, W, h).data, width: W, height: h })
          const diff = pageDiff(px(ca), px(cb), mine.pdf ? 22 : 60), [ta, tb] = await Promise.all([ours.text(n), mine.text(n)]), words = tb ? onlyIn(tb, ta).slice(0, 12) : []
          const changed = diff.boxes.length > 0 || words.length > 0
          out.push({ n, state: changed ? 'changed' : 'same', diff, words, ...(changed ? { ours: ca.toDataURL('image/jpeg', 0.8), mine: cb.toDataURL('image/jpeg', 0.8) } : {}) }); setRes([...out])
        }
        setRes(out); setOpen(out.find((x) => x.state === 'changed')?.n ?? null)
      } finally { ours.close(); mine.close() }
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)) } finally { setBusy('') }
  }
  const bad = res?.filter((x) => x.state !== 'same') ?? [], cur = res?.find((x) => x.n === open)
  return (
    <section className="esv-card">
      <h2><FileDiff size={17} aria-hidden /> مقایسهٔ صفحه‌به‌صفحه با فایل رسمی</h2><p>فایل یا اسکن در دست خود را با فایل ثبت‌شده مقایسه کنید. تفاوت‌ها روی صفحه علامت می‌خورد. اسکن باید صاف و کامل باشد.</p>
      <input ref={ref} type="file" hidden accept="application/pdf,image/png,image/jpeg" onChange={(e) => { void run(e.target.files?.[0]); e.target.value = '' }} />
      <div className="esv-acts">{file && <button type="button" disabled={!!busy} onClick={() => void run(file)}>مقایسهٔ «{file.name}»</button>}<button type="button" className="is-soft" disabled={!!busy} onClick={() => ref.current?.click()}>{busy ? <Loader2 size={15} className="animate-spin" /> : null} {busy || (file ? 'فایل دیگر' : 'انتخاب فایل یا اسکن')}</button></div>
      {err && <p className="esv-err" role="alert">{err}</p>}
      {res && !busy && <p className={`esv-result ${bad.length ? 'is-bad' : 'is-ok'}`} role="status"><b>{bad.length ? `${fa(bad.length)} صفحه از ${fa(res.length)} صفحه تفاوت دارد` : `هر ${fa(res.length)} صفحه با فایل رسمی یکی است`}</b></p>}
      {res && res.length > 0 && <div className="esv-pages" role="group" aria-label="صفحه‌ها">{res.map((x) => <button key={x.n} type="button" aria-pressed={open === x.n} disabled={x.state !== 'changed'} className={`is-${x.state === 'same' ? 'ok' : 'bad'}`} onClick={() => setOpen(x.n)}>صفحهٔ {fa(x.n)}<small>{{ same: 'یکی است', changed: 'تفاوت دارد', missing: 'در فایل شما نیست', extra: 'در فایل رسمی نیست' }[x.state]}</small></button>)}</div>}
      {cur?.mine && <>
        {!!cur.words?.length && <p>واژه‌ها یا ارقامی که فقط در فایل شماست: {cur.words.map((w, i) => <bdi key={i} className="esv-word">{w}</bdi>)}</p>}
        <div className="esv-pair">{([['فایل شما', cur.mine], ['فایل رسمی', cur.ours!]] as const).map(([l, src]) => <figure key={l}><figcaption>{l}</figcaption><div><img src={src} alt={`${l}، صفحهٔ ${fa(cur.n)}`} />{cur.diff?.boxes.slice(0, 80).map((b, i) => <i key={i} style={{ left: `${b.x * 100 - 0.3}%`, top: `${b.y * 100 - 0.3}%`, width: `${b.w * 100 + 0.6}%`, height: `${b.h * 100 + 0.6}%` }} />)}</div></figure>)}</div>
      </>}
    </section>
  )
}
