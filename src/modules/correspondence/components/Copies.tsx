import { useId, useState } from 'react'
import { UserPlus, X } from 'lucide-react'
import { useCorStore } from '../store/useCorStore'
import { HONORS } from '../lib/model'
import type { CcRow } from '../types'

const NOTES = ['جهت اطلاع', 'جهت اطلاع و اقدام لازم', 'جهت پیگیری', 'جهت دستور اقدام', 'جهت درج در سوابق']
const plain = (s: string) => s.replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/[\u200c\s]+/g, ' ').trim()
/** «رونوشت»: somebody with an account is found by his name and gets the letter in his inbox; anybody else is written by hand and stands on the paper only. */
export function Copies({ rows, people, addressees, onChange }: { rows: CcRow[]; people: { id: string; name: string; title: string }[]; addressees: string[]; onChange: (x: CcRow[]) => void }) {
  const id = useId(), names = useCorStore((s) => s.names), [q, setQ] = useState(''), has = new Set(rows.map((r) => r.user)), inside = new Set(people.map((p) => p.id)), t = plain(q)
  // the people of the project first; somebody else with an account can be named as well, on the paper only
  const all = t ? [...people, ...[...names].filter(([x]) => !inside.has(x)).map(([x, n]) => ({ id: x, ...n }))] : [], found = all.filter((p) => !has.has(p.id) && plain(`${p.name} ${p.title}`).includes(t)).slice(0, 7)
  const add = (p: { id: string | null; name: string; title: string }) => { onChange([...rows, { user: p.id && inside.has(p.id) ? p.id : null, honor: '', name: p.name, title: p.title, note: NOTES[0], shown: true }]); setQ('') }
  const set = (i: number, x: Partial<CcRow>) => onChange(rows.map((r, k) => (k === i ? { ...r, ...x } : r)))
  return (
    <fieldset className="cor-set"><legend>رونوشت</legend>
      {rows.length > 0 && <ul className="cor-cc">{rows.map((r, i) => <li key={i}>
        <div className="cor-cc-top">{r.user ? <span className="cor-in">در کارتابل او قرار می‌گیرد{addressees.includes(r.user) && ' (گیرندهٔ نامه هم هست)'}</span> : <span className="cor-out">فقط روی نامه نوشته می‌شود</span>}<button type="button" className="cor-x" aria-label={`حذف رونوشت ${r.name}`} onClick={() => onChange(rows.filter((_, k) => k !== i))}><X size={15} aria-hidden /></button></div>
        <select aria-label="عنوان احترام" value={r.honor} onChange={(e) => set(i, { honor: e.target.value })}>{[...new Set(['', ...HONORS, r.honor])].map((h) => <option key={h} value={h}>{h || 'بدون عنوان'}</option>)}</select>
        <input aria-label="نام" placeholder="نام" value={r.name} readOnly={!!r.user} onChange={(e) => set(i, { name: e.target.value })} />
        <input aria-label="سمت" placeholder="سمت" value={r.title} onChange={(e) => set(i, { title: e.target.value })} />
        <input aria-label="توضیح رونوشت" placeholder="توضیح، مثلاً جهت اطلاع" list={`${id}-n`} value={r.note} onChange={(e) => set(i, { note: e.target.value })} />
        {r.user && <label className="cor-cc-show"><input type="checkbox" checked={r.shown} onChange={(e) => set(i, { shown: e.target.checked })} /><span>نامش در رونوشت‌های پایین نامه نوشته شود{!r.shown && <small>نامه به کارتابل او می‌رود، ولی نامش نه روی نامه می‌آید و نه گیرنده و دیگر خوانندگان آن را می‌بینند.</small>}</span></label>}</li>)}</ul>}
      <datalist id={`${id}-n`}>{NOTES.map((x) => <option key={x} value={x} />)}</datalist>
      <div className="im-field" style={{ margin: 0 }}><label htmlFor={`${id}-q`}>افزودن رونوشت</label><input id={`${id}-q`} value={q} autoComplete="off" placeholder="نام یا سمت را بنویسید" onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (found.length === 1) add(found[0]); else if (t && !found.length) add({ id: null, name: q.trim(), title: '' }) } }} /></div>
      {t && <ul className="cor-found">{found.map((p) => <li key={p.id}><button type="button" onClick={() => add(p)}><UserPlus size={14} aria-hidden /><b>{p.name}</b><small>{p.title}{!inside.has(p.id) && ' · عضو این پروژه نیست، فقط روی نامه'}</small></button></li>)}<li><button type="button" onClick={() => add({ id: null, name: q.trim(), title: '' })}><UserPlus size={14} aria-hidden />افزودن دستی «{q.trim()}»</button></li></ul>}
    </fieldset>
  )
}
