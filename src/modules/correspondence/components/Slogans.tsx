import { useState } from 'react'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { ModalPortal } from '../../../components/common/ModalPortal'
import { JalaliDateInput } from '../../../components/common/JalaliDateInput'
import { todayTehran } from '../../../lib/today'
import { useAuthStore } from '../../../store/useAuthStore'
import { Chip, fmtD, Section } from '../../finance/components/fn'
import { useCorStore } from '../store/useCorStore'
import type { Slogan } from '../types'

/** the lines of the weeks and occasions: each comes by itself at the top of the new letters of its days */
export function Slogans() {
  const cs = useCorStore(), me = useAuthStore((s) => s.profile), list = cs.slogans ?? [], today = todayTehran()
  const may = !!me?.isAdmin || cs.people.some((p) => p.userId === me?.id && p.canManage)
  const [x, setX] = useState<Slogan | null>(null), [busy, setBusy] = useState(false)
  const save = async () => { if (!x) return; setBusy(true); const ok = await cs.saveSlogan(x); setBusy(false); if (ok) setX(null) }
  return (
    <Section title="شعار مناسبت‌ها" hint="در روزهای هر مناسبت، شعار آن به جای «باسمه تعالی» بالای نامه‌های تازه می‌آید. نویسنده می‌تواند آن را در همان نامه بردارد یا عوض کند." action={may && <button className="im-btn im-btn-primary im-btn-sm" onClick={() => setX({ id: '', text: '', from: today, to: today })}><Plus size={13} /> شعار جدید</button>}>
      {!list.length ? <p className="im-helper">هنوز شعاری ثبت نشده است.</p> : <ul className="cor-people">{list.map((s) => <li key={s.id}>
        <span><b>{s.text}</b><small>{fmtD(s.from)} تا {fmtD(s.to)}</small></span><span className="cor-chips">{s.from <= today && today <= s.to ? <Chip tone="good">امروز</Chip> : s.to < today ? <Chip>گذشته</Chip> : <Chip tone="warn">در راه</Chip>}</span>
        {may && <span className="cor-row"><button className="im-btn im-btn-ghost im-btn-sm" aria-label={`ویرایش ${s.text}`} onClick={() => setX(s)}><Pencil size={13} /></button><button className="im-btn im-btn-ghost im-btn-sm" aria-label={`حذف ${s.text}`} onClick={() => { if (window.confirm(`شعار «${s.text}» حذف شود؟`)) void cs.removeSlogan(s.id) }}><Trash2 size={13} /></button></span>}
      </li>)}</ul>}
      {x && <ModalPortal className="cor-root"><div className="im-overlay"><div className="im-modal fn-form" style={{ maxWidth: 520 }} role="dialog" aria-modal="true" aria-label="شعار مناسبت">
        <div className="im-modal-head"><div className="im-modal-title">{x.id ? 'ویرایش شعار' : 'شعار جدید'}</div><button className="im-modal-close" onClick={() => setX(null)} aria-label="بستن">✕</button></div>
        <div className="cor-form"><div className="im-field"><label htmlFor="sg-t">متن شعار</label><input id="sg-t" autoFocus maxLength={120} value={x.text} onChange={(e) => setX({ ...x, text: e.target.value })} /></div>
          <div className="fn-form-grid"><div className="im-field"><label>از</label><JalaliDateInput value={x.from} onChange={(from) => setX({ ...x, from })} /></div><div className="im-field"><label>تا</label><JalaliDateInput value={x.to} onChange={(to) => setX({ ...x, to })} /></div></div></div>
        <div className="fn-form-foot"><button className="im-btn im-btn-ghost" onClick={() => setX(null)}>انصراف</button><button className="im-btn im-btn-primary" disabled={busy || x.text.trim().length < 2 || !x.from || !x.to || x.to < x.from} onClick={() => void save()}>ذخیره</button></div>
      </div></div></ModalPortal>}
    </Section>
  )
}
