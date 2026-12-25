import { useId } from 'react'
import { useCorStore } from '../store/useCorStore'
import { party } from '../lib/model'
import type { LetterDir } from '../types'

/** choosing an earlier letter of the same project */
export function LetterRef({ label, projectId, value, onChange, dir }: { label: string; projectId: string; value: string | null; onChange: (id: string | null) => void; dir?: LetterDir }) {
  const letters = useCorStore((s) => s.letters), id = useId()
  const list = letters.filter((l) => l.projectId === projectId && (l.status === 'issued' || l.status === 'registered') && (!dir || l.dir === dir || l.id === value))
  return <div className="im-field"><label htmlFor={id}>{label}</label><select id={id} value={value ?? ''} onChange={(e) => onChange(e.target.value || null)}><option value="">—</option>{list.map((l) => <option key={l.id} value={l.id}>{(l.dir === 'in' ? l.theirNo || l.no : l.no)} · {l.subject.slice(0, 50)} · {party(l)}</option>)}</select></div>
}
