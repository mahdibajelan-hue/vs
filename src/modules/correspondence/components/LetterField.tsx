import { lazy, Suspense, useId, useState, type CSSProperties } from 'react'
import { faDigits, fmtD } from '../../finance/components/fn'
import { useDeepLinkStore } from '../../../store/useDeepLinkStore'
import { useModuleStore } from '../../../store/useModuleStore'
import { useProjectContextStore } from '../../../store/useProjectContextStore'
import { useCorStore } from '../store/useCorStore'
import { findLetter, useKnownLetters } from '../lib/useKnownLetters'

import '../correspondence.css'

const IncomingForm = lazy(() => import('./IncomingForm').then((m) => ({ default: m.IncomingForm })))

/** The number of a letter, in a form of any module: typed, or chosen from the letters of the project, whose date then comes along. Whoever may write letters can register one that is not in the register yet. */
export function LetterField({ projectId, value, onChange, dir, id, placeholder, autoFocus, disabled, style }: { projectId: string | null | undefined; value: string; onChange: (no: string, date?: string) => void; dir?: 'out' | 'in'; id?: string; placeholder?: string; autoFocus?: boolean; disabled?: boolean; style?: CSSProperties }) {
  const listId = useId(), known = useKnownLetters(projectId), load = useCorStore((s) => s.load)
  const [form, setForm] = useState(false)
  const list = known.list.filter((l) => !dir || l.dir === dir), hit = findLetter(list, value)
  const pick = (no: string) => { const l = findLetter(list, no); onChange(no, l?.date ?? undefined) }
  const register = async () => { await load(projectId!); setForm(true) }
  const done = async (registered?: string) => { setForm(false); if (!registered) return; const l = (await known.reload()).find((x) => x.id === registered); if (l) onChange(l.no, l.date ?? undefined) }
  return (
    <>
      <input id={id} dir="auto" list={list.length ? listId : undefined} value={value} placeholder={placeholder} autoFocus={autoFocus} disabled={disabled} style={style} onChange={(e) => pick(e.target.value)} />
      {list.length > 0 && <datalist id={listId}>{list.map((l) => <option key={l.id} value={l.no}>{`${l.subject.slice(0, 60)} · ${l.party}${l.date ? ` · ${fmtD(l.date)}` : ''}`}</option>)}</datalist>}
      {hit ? <small className="cor-hit">{hit.dir === 'in' ? 'وارده' : 'صادره'}: {hit.subject}</small>
        : known.write && dir !== 'out' && !disabled && value.trim() && <button type="button" className="cor-reg" onClick={(e) => { e.preventDefault(); void register() }}>این نامه در مکاتبات نیست؛ ثبت آن</button>}
      {form && <Suspense fallback={null}><IncomingForm projectId={projectId!} letter={null} text={null} theirNo={value.trim()} onClose={(r) => void done(r)} /></Suspense>}
    </>
  )
}

/** The number of a letter as text; it opens the letter for whoever may read it. */
export function LetterNo({ projectId, no }: { projectId: string | null | undefined; no: string }) {
  const hit = findLetter(useKnownLetters(no.trim() ? projectId : null).list, no)
  if (!hit) return <bdi>{no}</bdi>
  const open = () => {
    useDeepLinkStore.getState().request({ module: 'correspondence', recordId: hit.id, masterProjectId: projectId! })
    useProjectContextStore.getState().setProject(projectId!)
    useModuleStore.getState().enterModule('correspondence')
  }
  return <button type="button" className="cor-link" title={`باز کردن نامه: ${hit.subject}`} onClick={(e) => { e.stopPropagation(); open() }}><bdi>{faDigits(no)}</bdi></button>
}
