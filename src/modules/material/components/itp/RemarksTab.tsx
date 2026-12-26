import { useState } from 'react'
import { AlertOctagon, MessageSquarePlus } from 'lucide-react'
import { Chip, Section, fmtD } from '../../../finance/components/fn'
import { JalaliDateInput } from '../../../../components/common/JalaliDateInput'
import { act } from '../../lib/itp/api'
import { REMARK_FA, type Dossier, type FileRef, type Remark } from '../../lib/itp/model'
import { Area, Field, FileLinks, Files, Sheet, fa } from './bits'

/** What was found wrong with the goods: nonconformities (each with its number in the register of the project) and comments, with the answer and the closing of each. */
export function RemarksTab({ d, reload }: { d: Dossier; reload: () => void }) {
  const [add, setAdd] = useState<'ncr' | 'comment' | null>(null), [go, setGo] = useState<{ r: Remark; step: 'answer' | 'close' | 'reopen' } | null>(null), [all, setAll] = useState(false)
  const live = d.status === 'open' && !d.book_locked, contractor = live && d.sides.includes('contractor'), consultant = live && d.sides.includes('consultant')
  const points = d.itps.find((i) => i.status === 'approved')?.points ?? [], rejected = new Set(points.filter((p) => p.status === 'rejected').map((p) => p.id))
  const rows = d.remarks.filter((r) => all || r.status !== 'closed'), closed = d.remarks.filter((r) => r.status === 'closed').length
  return (
    <Section title="NCR و کامنت‌ها" hint="تا همهٔ این موارد بسته نشود، Release Note صادر نمی‌شود." action={consultant && <div className="qd-acts"><button className="im-btn im-btn-sm" onClick={() => setAdd('comment')}><MessageSquarePlus size={14} /> کامنت</button><button className="im-btn im-btn-sm" onClick={() => setAdd('ncr')}><AlertOctagon size={14} /> صدور NCR</button></div>}>
      {closed > 0 && <label className="qd-check"><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> نمایش {fa(closed)} مورد بسته‌شده</label>}
      {!rows.length && <p className="im-helper">مورد بازی نیست.</p>}
      <div className="qd-cards">{rows.map((r) => {
        const held = !!r.point_id && rejected.has(r.point_id)
        return (
          <article key={r.id}><header><b>{r.kind === 'ncr' ? <bdi dir="ltr">{r.code}</bdi> : 'کامنت'}{r.item_no && <> · ایستگاه <bdi dir="ltr">{r.item_no}</bdi></>}</b><Chip tone={REMARK_FA[r.status].tone}>{REMARK_FA[r.status].label}</Chip></header>
            <p dir="auto" style={{ whiteSpace: 'pre-wrap' }}>{r.body}</p>{r.action && <p dir="auto">اقدام خواسته‌شده: {r.action}</p>}<p className="im-helper">{r.made_name} · {fmtD(r.made_at.slice(0, 10))}{r.due_on && ` · مهلت ${fmtD(r.due_on)}`}</p><FileLinks files={r.files} />
            {r.answer && <div className="qd-part"><h4>پاسخ پیمانکار <small>{r.answered_name} · {fmtD(r.answered_at?.slice(0, 10))}</small></h4><p dir="auto">{r.answer}</p><FileLinks files={r.answer_files} /></div>}
            {r.close_note && <p className="im-helper" dir="auto">{r.status === 'closed' ? `بسته شد: ${r.close_note} (${r.closed_name} · ${fmtD(r.closed_at?.slice(0, 10))})${r.disposition === 'accept_deviation' ? ' · پذیرش با انحراف' : ''}` : `برگشت پاسخ: ${r.close_note}`}</p>}
            {r.status === 'answered' && held && <p className="im-helper">ایستگاه این NCR مردود است؛ پیمانکار بازرسی مجدد بخواهد. با قبول بازرسی مجدد، NCR خودکار بسته می‌شود.</p>}
            {(contractor && r.status !== 'closed') || (consultant && r.status === 'answered') ? <footer>{contractor && <button className={`im-btn im-btn-sm${r.status === 'open' ? ' im-btn-primary' : ''}`} onClick={() => setGo({ r, step: 'answer' })}>{r.status === 'open' ? 'پاسخ و مدرک رفع' : 'اصلاح پاسخ'}</button>}{consultant && r.status === 'answered' && <>{!held && <button className="im-btn im-btn-primary im-btn-sm" onClick={() => setGo({ r, step: 'close' })}>پذیرش پاسخ و بستن</button>}<button className="im-btn im-btn-sm" onClick={() => setGo({ r, step: 'reopen' })}>پاسخ کافی نیست</button></>}</footer> : null}
          </article>
        )
      })}</div>
      {add && <AddSheet d={d} kind={add} onClose={() => { setAdd(null); reload() }} />}
      {go && <StepSheet d={d} {...go} onClose={() => { setGo(null); reload() }} />}
    </Section>
  )
}
function AddSheet({ d, kind, onClose }: { d: Dossier; kind: 'ncr' | 'comment'; onClose: () => void }) {
  const [point, setPoint] = useState(''), [text, setText] = useState(''), [action, setAction] = useState(''), [due, setDue] = useState(''), [files, setFiles] = useState<FileRef[]>([])
  return (
    <Sheet title={kind === 'ncr' ? 'صدور NCR' : 'ثبت کامنت'} subtitle={d.title} submitLabel={kind === 'ncr' ? 'صدور NCR' : 'ثبت'} disabled={!text.trim()} onClose={onClose} onSubmit={() => act('mtl_remark_add', { p_dossier: d.id, p: { kind, point: point || null, text, action, due_on: due || null, files } }, kind === 'ncr' ? 'صدور NCR' : 'ثبت کامنت')}>
      <Field label="ایستگاه"><select aria-label="ایستگاه" value={point} onChange={(e) => setPoint(e.target.value)}><option value="">کل کالا</option>{d.itps.find((i) => i.status === 'approved')?.points.map((p) => <option key={p.id} value={p.id}>{p.no} · {p.title}</option>)}</select></Field>
      <Field label="شرح مغایرت" required><Area label="شرح" value={text} onChange={setText} /></Field><Field label="اقدام خواسته‌شده"><Area label="اقدام" rows={2} value={action} onChange={setAction} /></Field><Field label="مهلت پاسخ"><JalaliDateInput value={due} onChange={setDue} /></Field><Field label="پیوست"><Files projectId={d.master_project_id} files={files} onChange={setFiles} /></Field>
    </Sheet>
  )
}
function StepSheet({ d, r, step, onClose }: { d: Dossier; r: Remark; step: 'answer' | 'close' | 'reopen'; onClose: () => void }) {
  const [note, setNote] = useState(step === 'answer' ? r.answer : ''), [files, setFiles] = useState<FileRef[]>(step === 'answer' ? r.answer_files : [])
  const T = { answer: ['پاسخ و اقدام اصلاحی', 'ارسال پاسخ', 'چه اصلاح شد؟'], close: ['پذیرش پاسخ', 'بستن', 'نتیجهٔ بررسی'], reopen: ['برگشت پاسخ به پیمانکار', 'برگشت', 'چه چیزی کافی نیست؟'] }[step]
  return (
    <Sheet title={T[0]} subtitle={r.code ?? undefined} submitLabel={T[1]} disabled={!note.trim() || (step === 'answer' && r.kind === 'ncr' && !files.length)} onClose={onClose} onSubmit={() => act('mtl_remark_step', { p_id: r.id, p_step: step, p: { note, files } }, T[0])}>
      <blockquote dir="auto">{r.body}</blockquote><Field label={T[2]} required><Area label={T[2]} value={note} onChange={setNote} /></Field>
      {step === 'answer' && <Field label="مدارک رفع مغایرت" required={r.kind === 'ncr'}><Files projectId={d.master_project_id} files={files} onChange={setFiles} camera /></Field>}
    </Sheet>
  )
}
