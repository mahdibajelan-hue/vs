import { useState } from 'react'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { ModalPortal } from '../../../components/common/ModalPortal'
import { useAuthStore } from '../../../store/useAuthStore'
import { Section } from '../../finance/components/fn'
import { useCorStore } from '../store/useCorStore'
import type { Term } from '../lib/proof'

/** the company's own words: written one way in every letter, corrected by «بررسی نگارش», and with one English in every translation */
export function Terms() {
  const cs = useCorStore(), me = useAuthStore((s) => s.profile), list = cs.terms ?? []
  const may = !!me?.isAdmin || cs.people.some((p) => p.userId === me?.id && p.canManage)
  const [x, setX] = useState<Term | null>(null), [wrong, setWrong] = useState(''), [busy, setBusy] = useState(false)
  const edit = (t: Term) => { setX(t); setWrong(t.wrong.join('، ')) }
  const save = async () => { if (!x) return; setBusy(true); const ok = await cs.saveTerm({ ...x, wrong: wrong.split(/[،,\n]/).map((w) => w.trim()).filter(Boolean) }); setBusy(false); if (ok) setX(null) }
  return (
    <Section title="واژه‌نامهٔ شرکت" hint="نام‌ها و اصطلاح‌هایی که باید در همهٔ نامه‌ها یکسان نوشته شوند. «بررسی نگارش» شکل نادرست را اصلاح می‌کند و «نسخهٔ انگلیسی» معادل ثبت‌شده را به کار می‌برد." action={may && <button className="im-btn im-btn-primary im-btn-sm" onClick={() => edit({ id: '', term: '', wrong: [], en: '' })}><Plus size={13} /> واژهٔ جدید</button>}>
      {!list.length ? <p className="im-helper">هنوز واژه‌ای ثبت نشده است. نمونه: «صورت‌وضعیت» به جای «صورت وضعیت»، با معادل <bdi dir="ltr">Statement of Work Performed</bdi>.</p> : <ul className="cor-people">{list.map((t) => <li key={t.id}>
        <span><b>{t.term}</b><small>{t.wrong.length ? `به جای: ${t.wrong.join('، ')}` : 'شکل نادرستی ثبت نشده است'}</small></span><bdi dir="ltr" className="cor-en">{t.en}</bdi>
        {may && <span className="cor-row"><button className="im-btn im-btn-ghost im-btn-sm" aria-label={`ویرایش ${t.term}`} onClick={() => edit(t)}><Pencil size={13} /></button><button className="im-btn im-btn-ghost im-btn-sm" aria-label={`حذف ${t.term}`} onClick={() => { if (window.confirm(`«${t.term}» از واژه‌نامه حذف شود؟`)) void cs.removeTerm(t.id) }}><Trash2 size={13} /></button></span>}
      </li>)}</ul>}
      {x && <ModalPortal className="cor-root"><div className="im-overlay"><div className="im-modal fn-form" style={{ maxWidth: 520 }} role="dialog" aria-modal="true" aria-label="واژهٔ شرکت">
        <div className="im-modal-head"><div className="im-modal-title">{x.id ? 'ویرایش واژه' : 'واژهٔ جدید'}</div><button className="im-modal-close" onClick={() => setX(null)} aria-label="بستن">✕</button></div>
        <div className="cor-form">
          <div className="im-field"><label htmlFor="ct-t">شکل درست</label><input id="ct-t" autoFocus value={x.term} onChange={(e) => setX({ ...x, term: e.target.value })} /></div>
          <div className="im-field"><label htmlFor="ct-w">شکل‌های نادرست</label><textarea id="ct-w" rows={2} value={wrong} onChange={(e) => setWrong(e.target.value)} /><span className="im-helper">با ویرگول جدا کنید. هر کدام در متن نامه باشد، شکل درست پیشنهاد می‌شود.</span></div>
          <div className="im-field"><label htmlFor="ct-e">معادل انگلیسی</label><input id="ct-e" dir="ltr" value={x.en} onChange={(e) => setX({ ...x, en: e.target.value })} /></div>
        </div>
        <div className="fn-form-foot"><button className="im-btn im-btn-ghost" onClick={() => setX(null)}>انصراف</button><button className="im-btn im-btn-primary" disabled={busy || x.term.trim().length < 2} onClick={() => void save()}>ذخیره</button></div>
      </div></div></ModalPortal>}
    </Section>
  )
}
