import { tehranDateTime } from '../../../lib/today'
import { AUTH_FA } from '../../../lib/esign'
import { LOGO_INLINE } from '../../office/lib/letterhead'
import { clauses, scopeText } from '../lib/accord'

export interface SheetData { title: string; body: string; code?: string; project: string | null; sender_name: string; sender_title: string; sender_org: string; sender_sign?: string | null; sent_at?: string | null; sent_method?: string; party_name: string; party_title: string; party_org: string; party_sign?: string | null; answered_at?: string | null; answer_method?: string | null; accepted?: boolean; single?: boolean }
/** The agreement as a sheet of paper: the two parties, the clauses, and a place for each signature. */
export function AccordSheet({ a }: { a: SheetData }) {
  const side = (n: string, name: string, title: string, org: string) => <div><small>{n}</small><b>{org || name || 'گیرنده'}</b>{org && <span>{name}{title && `، ${title}`}</span>}{!org && title && <span>{title}</span>}</div>
  const sign = (n: string, name: string, title: string, org: string, img: string | null | undefined, at: string | null | undefined, how: string | null | undefined, wait: string) => (
    <div className={at ? 'is-signed' : ''}><small>{n}</small><b>{name || '—'}</b><span>{[title, org].filter(Boolean).join('، ')}</span>
      <div className="cor-ac-ink">{at ? (img ? <img src={img} alt={`امضای ${name}`} /> : <em>امضای الکترونیکی</em>) : <em>{wait}</em>}</div>
      {at && <small>{tehranDateTime(at)} · {AUTH_FA[how ?? ''] ?? 'رمز یک‌بارمصرف'}</small>}</div>)
  return (
    <article className="cor-ac" dir="rtl">
      <header><img src={LOGO_INLINE} alt="" /><div><h2>{a.title}</h2><p>{scopeText(a.project)}</p></div>{a.code && <bdi dir="ltr">{a.code}</bdi>}</header>
      <div className="cor-ac-two">{side(a.single ? 'کارفرما' : 'طرف اول', a.sender_name, a.sender_title, a.sender_org)}{side(a.single ? 'پذیرنده' : 'طرف دوم', a.party_name, a.party_title, a.party_org)}</div>
      <div className="cor-ac-body">{clauses(a.body).map((c, i) => <p key={i} className={c.no ? 'is-no' : ''}>{c.no && <i>{c.no}</i>}<span>{c.head && <b>{c.head}: </b>}{c.text}</span></p>)}</div>
      <div className={`cor-ac-two cor-ac-signs${a.single ? ' is-one' : ''}`}>
        {!a.single && sign('امضای طرف اول', a.sender_name, a.sender_title, a.sender_org, a.sender_sign, a.sent_at, a.sent_method, 'با ارسال امضا می‌شود')}
        {sign(a.single ? 'امضای پذیرنده' : 'امضای طرف دوم', a.party_name, a.party_title, a.party_org, a.party_sign, a.accepted ? a.answered_at : null, a.answer_method, 'هنوز امضا نشده است')}
      </div>
    </article>
  )
}
