import { useMemo, useState } from 'react'
import { Handshake, Plus } from 'lucide-react'
import { Chip, fmtD } from '../../finance/components/fn'
import { todayTehran } from '../../../lib/today'
import { AccordForm } from '../components/AccordForm'
import { AccordView } from '../components/AccordView'
import { ACCORD_FA, type AccordRow } from '../lib/accord'
import { ALL, useCorStore } from '../store/useCorStore'
import { GENERAL } from '../lib/model'

const day = (at: string | null) => (at ? fmtD(todayTehran(new Date(at))) : 'هنوز نه')
/** «توافق‌نامه‌ها»: who has agreed that a letter put in his inbox here is officially delivered. */
export function AccordsPage({ projectId, list, reload, nameOf, openId, setOpenId }: { projectId: string; list: AccordRow[]; reload: () => void; nameOf: (id: string) => string; openId: string | null; setOpenId: (id: string | null) => void }) {
  const cs = useCorStore(), scope = projectId === ALL || projectId === GENERAL ? null : projectId
  const [form, setForm] = useState(false)
  const may = cs.can(scope ?? GENERAL, 'sign') || cs.can(scope ?? GENERAL, 'manage')
  const taken = useMemo(() => list.filter((a) => (a.status === 'waiting' || a.status === 'accepted') && a.project_id === scope).map((a) => a.party), [list, scope])
  const mine = list.filter((a) => a.mine), sent = list.filter((a) => !a.mine)
  const row = (a: AccordRow) => <li key={a.id}><button type="button" onClick={() => setOpenId(a.id)}>
    <span className="cor-ac-who"><b>{a.mine ? a.sender_org || a.sender_name : a.party_name}</b><small>{[a.mine ? a.sender_name : [a.party_title, a.party_org].filter(Boolean).join('، '), a.project_id ? nameOf(a.project_id) : 'همهٔ پروژه‌ها'].filter(Boolean).join(' · ')}</small></span>
    <ol>{([['امضای طرف اول', a.sent_at], ['باز شدن', a.opened_at], [a.status === 'refused' ? 'نپذیرفتن' : 'امضای طرف دوم', a.answered_at]] as const).map(([t, at]) => <li key={t} className={at ? 'on' : ''}><span>{t}</span><small>{day(at)}</small></li>)}</ol>
    <Chip tone={ACCORD_FA[a.status].tone}>{a.mine && a.status === 'waiting' ? 'منتظر امضای شما' : ACCORD_FA[a.status].label}</Chip></button></li>
  return (
    <div style={{ display: 'grid', gap: 18 }}>
      <div className="cor-ac-intro"><Handshake size={22} aria-hidden /><p>طرف مقابل یک بار این توافق‌نامه را با رمز خود امضا می‌کند و می‌پذیرد که نامهٔ رسیده به کارتابلش، ابلاغ رسمی است و باید به آن پاسخ دهد. شناسهٔ توافق‌نامه در «گواهی ابلاغ» نامه‌های بعدی می‌آید.</p>{may && <button className="im-btn im-btn-primary" onClick={() => setForm(true)}><Plus size={14} aria-hidden /> توافق‌نامهٔ جدید</button>}</div>
      {mine.length > 0 && <section><h2 className="cor-h">برای شما</h2><ul className="cor-ac-list">{mine.map(row)}</ul></section>}
      {sent.length > 0 && <section>{mine.length > 0 && <h2 className="cor-h">فرستاده‌شده</h2>}<ul className="cor-ac-list">{sent.map(row)}</ul></section>}
      {!list.length && <div className="im-card im-empty"><Handshake size={26} aria-hidden /><p>{may ? 'هنوز توافق‌نامه‌ای فرستاده نشده است. متن آماده است؛ گیرنده را انتخاب کنید و بفرستید.' : 'توافق‌نامه‌ای برای شما نیست.'}</p></div>}
      {form && <AccordForm projectId={scope} project={scope ? nameOf(scope) : null} taken={taken} onClose={() => setForm(false)} onSent={() => { setForm(false); reload() }} />}
      {openId && <AccordView key={openId} id={openId} onClose={() => setOpenId(null)} onChange={reload} />}
    </div>
  )
}
