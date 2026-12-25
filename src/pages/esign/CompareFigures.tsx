import { useEffect, useState } from 'react'
import { Check, FileSearch, ListChecks, X } from 'lucide-react'

export interface FigureRow { label: string; value: string; key?: boolean }
/**
 * «ارقام را با برگه مقایسه کنید»: a scan reads the printed code only and never sees the paper or the file, so its holder says
 * whether the figures are the same. One touch on a row marks it as different; the answer decides the verdict at the top.
 */
export function CompareFigures({ rows, words, signed, said, ask, onSaid, onFile, missing }: { rows: FigureRow[]; words?: string | null; /** the figures come from the paper's own signed QR code */ signed: boolean; said: boolean | null
  /** false: a file was chosen, so nothing is asked */ ask: boolean; onSaid: (same: boolean | null) => void; onFile: () => void; /** labels of figures the chosen file does not hold */ missing: string[] }) {
  const [off, setOff] = useState<string[]>([])
  useEffect(() => { setOff([]) }, [rows.length])
  const mark = (l: string) => { const next = off.includes(l) ? off.filter((x) => x !== l) : [...off, l]; setOff(next); onSaid(next.length ? false : null) }
  const inner = (r: FigureRow) => <><span>{r.label}</span><b><bdi>{r.value}</bdi></b></>
  return (
    <section className="esv-card esv-cmp">
      <h2><ListChecks size={17} aria-hidden /> {ask ? 'ارقام را با برگهٔ خود مقایسه کنید' : 'ارقام ثبت‌شدهٔ این سند'}</h2>
      <p>{ask ? 'اسکن فقط کد چاپ‌شده را می‌خواند و خود برگه را نمی‌بیند. اگر رقمی روی برگه فرق دارد، روی همان ردیف بزنید.' : signed ? 'این ارقام از QR امضاشدهٔ برگه و سابقهٔ سامانه خوانده شد.' : 'این ارقام از محتوای امضاشدهٔ سند خوانده شد.'}</p>
      <ul>{rows.map((r) => { const bad = off.includes(r.label) || (!ask && missing.includes(r.label)); return <li key={r.label} className={`${r.key ? 'is-key' : ''} ${bad ? 'is-off' : ''}`}>
        {ask ? <button type="button" aria-pressed={bad} onClick={() => mark(r.label)}>{inner(r)}<em>{bad ? 'فرق دارد' : ''}</em></button> : <div>{inner(r)}<em>{bad ? 'در فایل شما نیست' : ''}</em></div>}</li> })}</ul>
      {words && <p className="esv-words">{words}</p>}
      {ask && <>
        <div className="esv-acts">
          <button type="button" className="is-same" aria-pressed={said === true} disabled={off.length > 0} onClick={() => onSaid(said === true ? null : true)}><Check size={16} aria-hidden /> همه را دیدم؛ یکی است</button>
          <button type="button" className="is-diff" aria-pressed={said === false} onClick={() => { if (said === false) setOff([]); onSaid(said === false ? null : false) }}><X size={16} aria-hidden /> یکی نیست</button>
        </div>
        <div className="esv-sure"><p><b>فایل PDF را دارید؟</b> راه قطعی همین است: فایل را انتخاب کنید تا هش آن سنجیده شود. بررسی روی دستگاه شما انجام می‌شود و فایل ارسال نمی‌شود.</p><button type="button" onClick={onFile}><FileSearch size={16} aria-hidden /> انتخاب فایل</button></div>
      </>}
    </section>
  )
}
