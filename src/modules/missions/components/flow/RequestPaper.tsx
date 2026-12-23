import { faNum, shamsi } from '../../lib/fa'
import { DIRECTION_LABEL } from '../../lib/travel'
import type { TravelData } from '../../repo/travelRepo'
import { PRIORITY_LABEL, VISIT_TYPE_LABEL, type Mission, type Objective } from '../../types'
import { DOC_TITLE, Head, KV, legMeans, PeopleTable, Signs } from '../travel/Papers'
import { faTime } from '../travel/inputs'

/**
 * «فرم درخواست مأموریت اداری» — the whole request on one sheet, as the applicant wrote it: the applicant signs it to send
 * it, the project executive signs it to approve it. Nothing else is shown; the actions sit under the paper.
 */
export function RequestPaper({ m, objectives, t }: { m: Mission; objectives: Objective[]; t: TravelData | null }) {
  const people = t ? [...t.participants].sort((a, b) => (a.role === 'requester' ? -1 : 1) - (b.role === 'requester' ? -1 : 1) || a.sort - b.sort) : []
  const legs = t?.legs ?? []
  const draft = m.status === 'draft' || m.status === 'returned'
  return (
    <article className="ms-a4" aria-label={DOC_TITLE.request}>
      <Head title={DOC_TITLE.request} m={m} docNo={`${m.code}-DR`} mark={draft || m.status === 'pending_approval' ? undefined : ['ms_request', m.id]} />
      <p className="note" style={{ textAlign: 'center', margin: '-4px 0 6px' }}>
        وضعیت: <span className="stamp" style={{ color: draft || m.status === 'pending_approval' ? '#b45309' : ['cancelled', 'rejected'].includes(m.status) ? '#b91c1c' : '#047857' }}>{draft ? 'پیش‌نویس — امضا نشده' : m.status === 'pending_approval' ? 'امضای متقاضی — در انتظار امضای مجری طرح' : ['cancelled', 'rejected'].includes(m.status) ? (m.status === 'rejected' ? 'ردشده' : 'لغوشده') : 'امضا و تأیید شده'}</span>
      </p>

      <section className="ms-a4-sec">
        <h2>۱. مشخصات مأموریت</h2>
        <KV items={[
          ['پروژه', m.projectName], ['محل بازدید', [m.destination, m.locationDetail].filter(Boolean).join(' — ') || '—'], ['نوع بازدید', VISIT_TYPE_LABEL[m.visitType]],
          ['مجری طرح (تأییدکننده)', m.approverName || '—'], ['از تاریخ', shamsi(m.startDate)], ['تا تاریخ', shamsi(m.endDate)],
        ]} />
      </section>

      <section className="ms-a4-sec">
        <h2>۲. متقاضی و همراهان</h2>
        {people.length ? <PeopleTable people={people} /> : <KV items={[['متقاضی', m.requesterName], ['همراهان', m.companions.join('، ') || 'بدون همراه']]} />}
      </section>

      <section className="ms-a4-sec">
        <h2>۳. اهداف مأموریت</h2>
        <table>
          <thead><tr><th className="ms-c">ردیف</th><th>هدف</th><th>معیار تحقق</th><th className="ms-c">اولویت</th></tr></thead>
          <tbody>
            {objectives.map((o, i) => <tr key={o.id}><td className="ms-c">{faNum(i + 1)}</td><td><b>{o.title}</b></td><td>{o.measure || '—'}</td><td className="ms-c">{PRIORITY_LABEL[o.priority]}</td></tr>)}
            {!objectives.length && <tr><td colSpan={4} style={{ textAlign: 'center' }}>هدفی ثبت نشده است.</td></tr>}
          </tbody>
        </table>
      </section>

      <section className="ms-a4-sec">
        <h2>۴. موضوعات، ملاقات‌ها و خروجی مورد انتظار</h2>
        <KV items={[
          ['افراد و شرکت‌های مورد ملاقات', m.visitees.filter((v) => v.name.trim()).map((v) => [v.name, v.role, v.org].filter(Boolean).join(' / ')).join('؛ ') || '—'],
          ['موضوعات و مسائل مورد بررسی', m.topicsOfInterest || '—'],
          ['خروجی مورد انتظار', m.expectedOutput || '—'],
        ]} />
      </section>

      <section className="ms-a4-sec">
        <h2>۵. مسیر، زمان و وسیلهٔ نقلیه</h2>
        <table>
          <thead><tr><th>مسیر</th><th>مبدأ ← مقصد</th><th>وسیلهٔ نقلیه</th><th className="ms-c">تاریخ و ساعت پیشنهادی</th><th>توضیح</th></tr></thead>
          <tbody>
            {legs.map((l) => (
              <tr key={l.id}>
                <td>{DIRECTION_LABEL[l.direction]}</td><td>{l.origin || '—'} ← {l.destination || '—'}</td>
                <td>{l.direction === 'back' && l.deferred ? 'برگشت باز (بعداً درخواست می‌شود)' : legMeans(l)}</td>
                <td className="ms-c">{shamsi(l.proposedDate)} {l.direction === 'back' && l.deferred ? '(تقریبی)' : faTime(l.proposedTime)}</td>
                <td>{l.note || '—'}</td>
              </tr>
            ))}
            {!legs.length && <tr><td colSpan={5} style={{ textAlign: 'center' }}>{m.originCity || '—'} ← {m.destinationCity || '—'}</td></tr>}
          </tbody>
        </table>
        {m.ticketNote && <p className="note" style={{ marginTop: 4 }}>توضیح برای تهیهٔ بلیت: {m.ticketNote}</p>}
      </section>

      <Signs doc="request" sigs={(t?.signatures ?? []).filter((s) => s.doc === 'request')} />
    </article>
  )
}
