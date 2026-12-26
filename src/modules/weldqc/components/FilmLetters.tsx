import { useEffect, useRef, useState } from 'react'
import { Check, CircleAlert, Loader2, Pencil, Type, X } from 'lucide-react'
import * as repo from '../repo'
import { useWqStore } from '../store/useWqStore'
import { against, fieldsOf, type Letters } from '../film/fields'
import type { Reading } from '../film/letters'
import { toGray } from '../lib/detect'
import { pixelsOf } from '../lib/filmWork'
import { learnLetters, lettersOf, readFilmLetters } from '../lib/letterRead'
import { splitStamps } from '../../execution/lib/registers'

const NAME = { joint: 'سرجوش', od: 'قطر', thk: 'ضخامت', date: 'تاریخ', stamps: 'مهر جوشکاران' }
/** the lead letters of the film on the table, beside the record of the weld it was filed under: a film in the wrong file shows here */
export function FilmLetters({ film, img, ppm, weld, od, thk, canWrite, start }: { film: repo.Film; img: HTMLImageElement; ppm: number | null; weld: repo.QcWeld; od: number | null; thk: number | null; canWrite: boolean; /** the finds are in: the machine is free */ start: boolean }) {
  const st = useWqStore(), [own, setOwn] = useState<Letters | null>(film.letters), [busy, setBusy] = useState(false), [edit, setEdit] = useState<{ side: 'top' | 'bottom'; text: string }[] | null>(null), reading = useRef<Reading | null>(null), began = useRef(false)
  const read = async () => { setBusy(true); try { const p = pixelsOf(img, 12000), r = await readFilmLetters(toGray(p.data, p.w, p.h), ppm ? ppm * p.k : null); reading.current = r.reading; const l = r.reading ? lettersOf(r.reading) : null; if (l && !own?.by) { setOwn(l); if (canWrite) void repo.updateFilm(film.id, { letters: l }).catch(() => undefined) } } catch { /* the letters are a help, not a condition */ } setBusy(false) }
  useEffect(() => { if (start && !film.letters && !began.current) { began.current = true; void read() } }, [start]) // eslint-disable-line react-hooks/exhaustive-deps
  const save = async () => { if (!edit || !own) return; const lines = edit.map((l) => ({ ...l, text: l.text.trim().toUpperCase() })).filter((l) => l.text), next: Letters = { ...own, at: new Date().toISOString(), lines, fields: fieldsOf(lines), by: st.me() }; const ok = await st.run('حروف سربی اصلاح شد و موتور آن را یاد گرفت', async () => { await repo.updateFilm(film.id, { letters: next }); await learnLetters(film.id ? st.projectId! : '', reading.current, own, edit).catch(() => undefined) }); if (ok) { setOwn(next); setEdit(null) } }
  if (busy) return <p className="is-dim"><Loader2 size={13} className="animate-spin" aria-hidden /> خواندن حروف سربی…</p>
  if (!own || (!own.lines.length && !edit)) return start && own ? <p className="is-dim">حرف سربی خوانایی روی این فیلم پیدا نشد.</p> : null
  const stamps = [...new Set(Object.values(weld.stampsBy).flat().flatMap((s) => splitStamps(s)))], rows = against(own.fields, { weld: weld.weld, odIn: od ? od / 25.4 : null, thkMm: thk, date: '', stamps }), wrong = rows.filter((r) => r.say === 'diff')
  return <section className="lt-lead"><header><Type size={15} aria-hidden /><b>حروف سربی فیلم</b>{own.by ? <span>اصلاح: {own.by}</span> : null}{canWrite && !edit && <button type="button" onClick={() => { if (!reading.current) void read(); setEdit(own.lines.map((l) => ({ ...l }))) }}><Pencil size={13} aria-hidden /> اصلاح</button>}</header>
    {edit ? <form onSubmit={(e) => { e.preventDefault(); void save() }}>{edit.map((l, i) => <label key={i}><span>{l.side === 'top' ? 'بالای جوش' : 'پایین جوش'}</span><input dir="ltr" value={l.text} spellCheck={false} onChange={(e) => setEdit(edit.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))} /></label>)}<div><button type="submit"><Check size={14} aria-hidden /> ثبت متن درست</button><button type="button" onClick={() => setEdit(null)}><X size={14} aria-hidden /> انصراف</button></div></form>
      : <><ul>{rows.map((r) => <li key={r.k} data-say={r.say}>{r.say === 'ok' ? <Check size={13} aria-hidden /> : r.say === 'diff' ? <CircleAlert size={13} aria-hidden /> : null}<span>{NAME[r.k]}</span><bdi dir="ltr">{r.read}</bdi></li>)}</ul>
        {wrong.length > 0 && <p className="is-warn">{wrong.map((r) => (r.k === 'joint' ? `شمارهٔ سرجوش روی فیلم ${r.read} است و پرونده ${weld.weld}` : r.k === 'stamps' ? `مهر ${r.missing!.join('، ')} در پرونده هست ولی روی فیلم خوانده نشد` : r.k === 'od' ? `قطر روی فیلم ${r.read} و در پرونده ${od ? Math.round((od / 25.4) * 100) / 100 : '—'} اینچ است` : `ضخامت روی فیلم ${r.read} با پرونده نمی‌خواند`)).join('؛ ')}. بررسی کنید فیلم در پروندهٔ درست است.</p>}
        {!rows.length && <p className="is-dim" dir="ltr">{own.lines.map((l) => l.text).join(' / ')}</p>}</>}
  </section>
}
