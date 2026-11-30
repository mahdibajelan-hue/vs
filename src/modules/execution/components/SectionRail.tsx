import { useEffect, useRef, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { fa } from './common'
import { chainText } from '../lib/chainage'
import type { SectionView } from '../lib/sections'

/**
 * The row of section cards over the line, with a way through a long line: the previous / next section and a picker that
 * jumps to any section (by number and chainage). The cards are the caller's; the open one is kept in view.
 */
export function SectionRail({ sections, cur, onPick, card }: { sections: SectionView[]; cur: number; onPick: (sec: number) => void; card: (s: SectionView) => ReactNode }) {
  const rail = useRef<HTMLElement>(null)
  useEffect(() => { rail.current?.querySelector('.sb-sec.on')?.scrollIntoView({ block: 'nearest', inline: 'center' }) }, [cur, sections.length])
  const i = sections.findIndex((s) => s.sec === cur)
  const withPipes = sections.filter((s) => s.pipes.length).length
  return (
    <div className="sb-railwrap">
      <div className="sb-railbar">
        <button type="button" className="sb-railbtn" disabled={i <= 0} onClick={() => onPick(sections[i - 1].sec)} aria-label="سکشن قبلی"><ChevronRight size={16} aria-hidden /> قبلی</button>
        <label className="sb-jump"><span>برو به</span>
          <select value={cur} onChange={(e) => onPick(Number(e.target.value))} aria-label="رفتن به سکشن">
            {sections.map((s) => <option key={s.sec} value={s.sec}>{`سکشن ${fa(s.sec)} — از ${chainText(s.fromKm)} تا ${chainText(s.toKm)}${s.pipes.length ? ` — ${fa(s.pipes.length)} لوله` : ' — خالی'}`}</option>)}
          </select></label>
        <button type="button" className="sb-railbtn" disabled={i < 0 || i >= sections.length - 1} onClick={() => onPick(sections[i + 1].sec)} aria-label="سکشن بعدی">بعدی <ChevronLeft size={16} aria-hidden /></button>
        <small className="sb-railsum">{fa(sections.length)} سکشن از کیلومتر {chainText(sections[0]?.fromKm ?? 0)} · {fa(withPipes)} سکشن دارای لولهٔ ریسه‌شده</small>
      </div>
      <nav className="sb-rail" ref={rail} aria-label="سکشن‌ها">{sections.map(card)}</nav>
    </div>
  )
}
