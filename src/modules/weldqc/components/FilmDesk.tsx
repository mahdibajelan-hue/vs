import { lazy, Suspense, useState } from 'react'
import type { QcWeld } from '../repo'
import { FilmViewer } from './FilmViewer'

const FilmTable = lazy(() => import('./FilmTable').then((m) => ({ default: m.FilmTable })))
/** the light table is made for a computer: a wide screen and a mouse. Phones and tablets keep the plain viewer */
const forTable = () => typeof matchMedia !== 'undefined' && matchMedia('(min-width: 1180px) and (min-height: 600px) and (hover: hover) and (pointer: fine)').matches

export function FilmDesk({ filmId, weld, readOnly, onClose, onFilm }: { filmId: string; weld: QcWeld; readOnly: boolean; onClose: () => void; onFilm: (id: string) => void }) {
  const [plain, setPlain] = useState(() => !forTable())
  if (plain) return <FilmViewer filmId={filmId} weld={weld} readOnly={readOnly} onClose={onClose} />
  return <Suspense fallback={<div className="wq-viewer" aria-busy="true" />}><FilmTable key={filmId} filmId={filmId} weld={weld} readOnly={readOnly} onClose={onClose} onFilm={onFilm} onNoLight={() => setPlain(true)} /></Suspense>
}
