import { useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { Search, X } from 'lucide-react'
import { faDigits, fmtD } from '../../finance/components/fn'
import { useCorStore } from '../store/useCorStore'
import { offers, party } from '../lib/model'
import type { CorLetter, LetterDir } from '../types'

const noOf = (l: CorLetter) => (l.dir === 'in' ? l.theirNo || l.no : l.no)
/** choosing an earlier letter of the same project: found by a part of its number, its subject or its other party, the newest first */
export function LetterRef({ label, projectId, value, onChange, dir }: { label: string; projectId: string; value: string | null; onChange: (id: string | null) => void; dir?: LetterDir }) {
  const letters = useCorStore((s) => s.letters), id = useId(), [q, setQ] = useState(''), [open, setOpen] = useState(false), [at, setAt] = useState(0), box = useRef<HTMLInputElement>(null), list = useRef<HTMLUListElement>(null)
  const all = useMemo(() => letters.filter((l) => l.projectId === projectId && (l.status === 'issued' || l.status === 'registered') && (!dir || l.dir === dir)), [letters, projectId, dir])
  const found = useMemo(() => (open ? offers(all, q) : []), [open, all, q]), now = value ? letters.find((l) => l.id === value) : undefined
  const pick = (l: CorLetter) => { onChange(l.id); setOpen(false); setQ('') }
  const go = (i: number) => { setAt(i); requestAnimationFrame(() => list.current?.children[i]?.scrollIntoView({ block: 'nearest' })) }
  const keys = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (!open) setOpen(true); else if (found.length) go((at + (e.key === 'ArrowDown' ? 1 : -1) + found.length) % found.length) }
    else if (e.key === 'Enter' && open) { e.preventDefault(); if (found[at]) pick(found[at]) }
    else if (e.key === 'Escape' && open) { e.stopPropagation(); setOpen(false) }
  }
  if (value) return <div className="im-field"><span className="cor-lab" id={`${id}-l`}>{label}</span><div className="cor-ref-on" role="group" aria-labelledby={`${id}-l`}>{now ? <span><b><bdi>{faDigits(noOf(now))}</bdi></b> {now.subject}<small>{party(now)}{now.letterDate && ` · ${fmtD(now.letterDate)}`}</small></span> : <span>نامهٔ انتخاب‌شده</span>}
    <button type="button" className="cor-x" aria-label={`برداشتن «${label}»`} onClick={() => { onChange(null); requestAnimationFrame(() => box.current?.focus()) }}><X size={15} aria-hidden /></button></div></div>
  return (
    <div className="im-field cor-ref" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false) }}><label htmlFor={id}>{label}</label>
      <div className="cor-ref-in"><Search size={15} aria-hidden /><input ref={box} id={id} role="combobox" aria-expanded={open} aria-controls={`${id}-o`} aria-autocomplete="list" aria-activedescendant={open && found[at] ? `${id}-${at}` : undefined} autoComplete="off" value={q} disabled={!all.length} placeholder={all.length ? 'شماره، موضوع یا نام طرف نامه' : 'هنوز نامه‌ای برای انتخاب نیست'}
        onFocus={() => { setOpen(true); setAt(0) }} onClick={() => setOpen(true)} onChange={(e) => { setQ(e.target.value); setOpen(true); setAt(0) }} onKeyDown={keys} /></div>
      {open && all.length > 0 && <div className="cor-ref-pop"><ul ref={list} id={`${id}-o`} role="listbox" aria-label={label}>{found.map((l, i) => <li key={l.id} id={`${id}-${i}`} role="option" aria-selected={i === at} onPointerDown={(e) => e.preventDefault()} onPointerMove={() => { if (i !== at) setAt(i) }} onClick={() => pick(l)}><span><b><bdi>{faDigits(noOf(l))}</bdi></b> {l.subject}</span><small>{l.dir === 'in' ? 'وارده' : 'صادره'} · {party(l)}{l.letterDate && ` · ${fmtD(l.letterDate)}`}</small></li>)}</ul>
        <p>{!found.length ? 'نامه‌ای با این مشخصات در این پروژه پیدا نشد.' : found.length < 12 ? '' : q.trim() ? 'برای نتیجهٔ دقیق‌تر، بیشتر بنویسید.' : 'تازه‌ترین نامه‌ها؛ برای بقیه جست‌وجو کنید.'}</p></div>}
    </div>
  )
}
