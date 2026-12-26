import { useState } from 'react'
import { CircleAlert, CircleCheck } from 'lucide-react'
import { Chip, Section, fmtD } from '../../../finance/components/fn'
import { act } from '../../lib/itp/api'
import { RELEASE_FA, type Dossier, type Release } from '../../lib/itp/model'
import { Area, Field, FileLinks, Sheet, fa } from './bits'
import type { DTab } from '../../pages/itp/DossierPage'

const GAP: Record<string, [string, DTab]> = { itp: ['ITP', 'plan'], point: ['ایستگاه نگذشته', 'stations'], ncr: ['NCR باز', 'remarks'], comment: ['کامنت باز', 'remarks'], visit: ['بازرسی در جریان', 'visits'], doc: ['مدرک پیش از حمل', 'book'] }
/** What still stands before the goods may leave the factory, and the notes that let them go. */
export function ReleaseTab({ d, reload, onTab }: { d: Dossier; reload: () => void; onTab: (t: DTab) => void }) {
  const [go, setGo] = useState<{ r: Release; ok: boolean } | null>(null), [note, setNote] = useState('')
  const kinds = Object.keys(GAP).map((k) => [k, d.gaps.filter((g) => g.kind === k)] as const).filter(([, g]) => g.length), full = d.released >= d.qty
  return (
    <>
      <Section title="شرط‌های ترخیص" hint="سامانه پیش از صدور و پیش از تأیید Release Note این شرط‌ها را می‌سنجد؛ با نوشتن علت نمی‌توان از آن‌ها گذشت.">
        {!d.gaps.length ? <p className="qd-ok"><CircleCheck size={16} /> {full ? 'همهٔ مقدار این کالا ترخیص شده است.' : 'همهٔ شرط‌ها برقرار است؛ بازرس این کالا از صفحهٔ خود Release Note صادر می‌کند.'}</p>
          : <ul className="qd-gaps">{kinds.map(([k, gs]) => <li key={k}><CircleAlert size={15} /><div><button type="button" className="mt-linkbtn" onClick={() => onTab(GAP[k][1])}>{fa(gs.length)} {GAP[k][0]}</button><span dir="auto">{gs.slice(0, 5).map((g) => g.label).join('، ')}{gs.length > 5 && ` و ${fa(gs.length - 5)} مورد دیگر`}</span></div></li>)}</ul>}
      </Section>
      <Section title="Release Note" hint={`${fa(d.released)} از ${fa(d.qty)} ${d.unit} ترخیص شده است. محموله و رسید بیش از این مقدار ثبت نمی‌شود.`}>
        {!d.releases.length && <p className="im-helper">هنوز صادر نشده است.</p>}
        <div className="qd-cards">{d.releases.map((r) => <article key={r.id}><header><b><bdi dir="ltr">{r.note_no}</bdi> · {fa(r.qty)} {d.unit}</b><Chip tone={RELEASE_FA[r.status].tone}>{RELEASE_FA[r.status].label}</Chip></header><p className="im-helper">بازرس: {r.issued_name} · {fmtD(r.issued_at.slice(0, 10))}{r.decided_at && ` · مشاور: ${r.decided_name} · ${fmtD(r.decided_at.slice(0, 10))}`}</p>{r.note && <p dir="auto">{r.note}</p>}{r.decide_note && <p dir="auto">نظر مشاور: {r.decide_note}</p>}<FileLinks files={r.files} />
          {r.status === 'issued' && d.sides.includes('consultant') && <footer><button className="im-btn im-btn-primary im-btn-sm" onClick={() => { setNote(''); setGo({ r, ok: true }) }}>تأیید</button><button className="im-btn im-btn-sm" onClick={() => { setNote(''); setGo({ r, ok: false }) }}>برگشت به بازرس</button></footer>}</article>)}</div>
        {d.shipments.length > 0 && <div className="qd-part"><h4>محموله‌های این سفارش و کالا</h4><ul className="im-helper">{d.shipments.map((s) => <li key={s.no}><bdi dir="ltr">{s.no}</bdi> · {fmtD(s.on)} · {fa(s.qty)} {d.unit}</li>)}</ul></div>}
      </Section>
      {go && <Sheet signed title={go.ok ? 'تأیید Release Note' : 'برگشت Release Note'} subtitle={<bdi dir="ltr">{go.r.note_no}</bdi>} submitLabel={go.ok ? 'امضا و تأیید' : 'برگشت'} danger={!go.ok} disabled={!go.ok && !note.trim()} onClose={() => { setGo(null); reload() }} onSubmit={() => act('mtl_release_decide', { p_id: go.r.id, p: { ok: go.ok, note } }, 'تصمیم دربارهٔ Release Note')}>
        {go.ok && <p className="im-helper">پس از تأیید، {fa(go.r.qty)} {d.unit} قابل حمل است و مرحلهٔ «ترخیص» سفارش هم به‌روز می‌شود.</p>}<Field label={go.ok ? 'توضیح' : 'علت برگشت'} required={!go.ok}><Area label="توضیح" value={note} onChange={setNote} /></Field></Sheet>}
    </>
  )
}
