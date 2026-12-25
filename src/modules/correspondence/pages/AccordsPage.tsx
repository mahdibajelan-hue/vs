import { Handshake } from 'lucide-react'
import { Chip, fmtD } from '../../finance/components/fn'
import { todayTehran } from '../../../lib/today'
import { useAuthStore } from '../../../store/useAuthStore'
import { AccordTextCard } from '../components/AccordTextCard'
import { AccordView } from '../components/AccordView'
import { ACCORD_FA, type AccordRow } from '../lib/accord'

const day = (at: string | null) => (at ? fmtD(todayTehran(new Date(at))) : 'هنوز نه')
/** «توافق‌نامه‌ها»: who has agreed that a letter put in his inbox here is officially delivered; for the system admin also the text and its switch. */
export function AccordsPage({ list, reload, nameOf, openId, setOpenId }: { list: AccordRow[]; reload: () => void; nameOf: (id: string) => string; openId: string | null; setOpenId: (id: string | null) => void }) {
  const admin = useAuthStore((s) => !!s.profile?.isAdmin)
  const mine = list.filter((a) => a.mine), sent = list.filter((a) => !a.mine)
  const row = (a: AccordRow) => <li key={a.id}><button type="button" onClick={() => setOpenId(a.id)}>
    <span className="cor-ac-who"><b>{a.mine ? a.sender_org || a.sender_name : a.party_name}</b><small>{[a.mine ? a.sender_name : [a.party_title, a.party_org].filter(Boolean).join('، '), a.project_id ? nameOf(a.project_id) : 'همهٔ پروژه‌ها'].filter(Boolean).join(' · ')}</small></span>
    <ol>{([[a.single ? 'قرار گرفتن پیش رو' : 'امضای طرف اول', a.sent_at], ['باز شدن', a.opened_at], [a.status === 'refused' ? 'نپذیرفتن' : a.single ? 'امضا' : 'امضای طرف دوم', a.answered_at]] as const).map(([t, at]) => <li key={t} className={at ? 'on' : ''}><span>{t}</span><small>{day(at)}</small></li>)}</ol>
    <Chip tone={ACCORD_FA[a.status].tone}>{a.mine && a.status === 'waiting' ? 'منتظر امضای شما' : ACCORD_FA[a.status].label}</Chip></button></li>
  return (
    <div style={{ display: 'grid', gap: 18 }}>
      {admin && <AccordTextCard stamp={list} />}
      {mine.length > 0 && <section><h2 className="cor-h">برای شما</h2><ul className="cor-ac-list">{mine.map(row)}</ul></section>}
      {sent.length > 0 && <section><h2 className="cor-h">امضاها</h2><ul className="cor-ac-list">{sent.map(row)}</ul></section>}
      {!list.length && <div className="im-card im-empty"><Handshake size={26} aria-hidden /><p>هنوز توافق‌نامه‌ای امضا نشده است.</p></div>}
      {openId && <AccordView key={openId} id={openId} onClose={() => setOpenId(null)} onChange={reload} />}
    </div>
  )
}
