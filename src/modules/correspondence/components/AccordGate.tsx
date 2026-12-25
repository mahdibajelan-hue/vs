import { useState } from 'react'
import { LockKeyhole } from 'lucide-react'
import { tehranDateTime } from '../../../lib/today'
import type { Due } from '../lib/accord'
import { AccordView } from './AccordView'

/** The first thing a contractor's or consultant's project manager sees in «مکاتبات»: the agreement. Until it is signed the letters stay closed, on the server too. */
export function AccordGate({ list, onChange, onAgain, onLater }: { list: Due[]; onChange: () => void; onAgain: () => void; /** other projects are open to him */ onLater?: () => void }) {
  const [at, setAt] = useState(0), d = list[Math.min(at, list.length - 1)]
  const head = <header className="cor-gate-head"><LockKeyhole size={24} aria-hidden /><div><h2>مکاتبات «{d.project}» پس از امضای این توافق‌نامه برای شما باز می‌شود</h2><p>متن را بخوانید، پذیرش را تیک بزنید و با رمز یک‌بارمصرف خود امضا کنید. امضا یک بار است و نسخهٔ آن برای کارفرما فرستاده می‌شود.</p></div>{onLater && <button type="button" className="im-btn" onClick={onLater}>بعداً؛ پروژه‌های دیگر</button>}</header>
  return (
    <div className="cor-gate-wrap">
      {list.length > 1 && <div className="im-seg" role="group" aria-label="پروژه‌های منتظر امضا">{list.map((x, i) => <button key={x.project_id} type="button" aria-pressed={x === d} className={x === d ? 'on' : ''} onClick={() => setAt(i)}>{x.project}</button>)}</div>}
      {d.status === 'refused'
        ? <section className="cor-gate fn-form">{head}<p className="cor-note is-warn">این توافق‌نامه را{d.answered_at && ` در ${tehranDateTime(d.answered_at)}`} نپذیرفته‌اید؛ مکاتبات این پروژه برای شما بسته است.</p><div className="fn-form-foot"><button type="button" className="im-btn im-btn-primary" onClick={onAgain}>دوباره بررسی می‌کنم</button></div></section>
        : <AccordView key={d.id} id={d.id} gate={head} onClose={() => undefined} onChange={onChange} />}
    </div>
  )
}
