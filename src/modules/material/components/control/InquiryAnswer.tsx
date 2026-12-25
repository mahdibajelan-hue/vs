import { LetterField } from '../../../correspondence/components/LetterField'
import { useEffect, useRef, useState } from 'react'
import { CheckCheck, FileUp, Loader2 } from 'lucide-react'
import { ModalPortal } from '../../../../components/common/ModalPortal'
import { JalaliDateInput } from '../../../../components/common/JalaliDateInput'
import { parseNum } from '../../../../lib/parseNum'
import { useMaterialControlStore } from '../../store/useMaterialControlStore'
import type { MaterialModel } from '../../lib/control/useMaterialModel'
import { answerError, fillAnswer, readReply, type AnswerLine } from '../../lib/control/inquiry'
import { TEST_NEED_FA, goodsText } from '../../lib/control/employer'
import { readXlsx } from '../../lib/control/xlsx'
import type { Inquiry } from '../../types'
import { DecInput } from './DecInput'
import { DocFiles, type DocFile } from './DocFiles'
import { fa } from './common'

/** The answer of the employer's stores, line by line: what is there, whether it fits the project, and how much of it is taken. */
export function InquiryAnswer({ projectId, model: m, inquiry, onClose }: { projectId: string; model: MaterialModel; inquiry: Inquiry; onClose: () => void }) {
  const cs = useMaterialControlStore()
  const src = cs.inquiryLines.filter((l) => l.inquiryId === inquiry.id)
  const byId = new Map(m.materials.map((x) => [x.id, x]))
  const srcOf = new Map(src.map((l) => [l.id, l]))
  const mat = (id: string) => byId.get(srcOf.get(id)?.materialId ?? '')
  // no more than was asked and is still lacking; what this answer already gave is free to be given again
  const maxOf = (id: string) => { const l = srcOf.get(id)!, p = m.positions.get(l.materialId); return Math.max(0, Math.min(l.qty, Math.round(((p?.diffQty ?? 0) + (l.employerItemId ? l.accepted : 0)) * 1e6) / 1e6)) }
  const [lines, setLines] = useState<AnswerLine[]>(() => src.map((l) => ({ id: l.id, available: l.available, suitable: l.suitable, accepted: l.accepted, place: l.place, note: l.note, testNeed: cs.employerItems.find((e) => e.id === l.employerItemId)?.testNeed ?? 'unknown' })))
  const [no, setNo] = useState(inquiry.replyNo)
  const [date, setDate] = useState(inquiry.replyDate ?? m.today)
  const [note, setNote] = useState(inquiry.replyNote)
  const [files, setFiles] = useState<DocFile[]>(inquiry.replyFiles)
  const [msg, setMsg] = useState('')
  const [tried, setTried] = useState(false)
  const [busy, setBusy] = useState(false)
  const [dirty, setDirty] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const put = (id: string, p: Partial<AnswerLine>) => { setDirty(true); setLines((xs) => xs.map((l) => (l.id === id ? fillAnswer(l, p, maxOf(id)) : l))) }
  const errs = new Map(lines.map((l) => [l.id, answerError(l, maxOf(l.id))])), bad = [...errs.values()].filter(Boolean).length
  const taken = lines.filter((l) => l.accepted > 0).length, rest = lines.filter((l) => l.accepted < maxOf(l.id)).length
  const load = async (f?: File) => {
    if (input.current) input.current.value = ''
    if (!f) return
    try {
      const r = readReply(await readXlsx(f), lines, (id) => mat(id)?.itemUid ?? '', maxOf)
      setLines(r.lines); setDirty(true)
      setMsg(r.found ? `پاسخ ${fa(r.found)} قلم از ${fa(lines.length)} خوانده شد${r.unknown ? `؛ ${fa(r.unknown)} ردیف فایل در این نامه نیست` : ''}. پیش از ثبت بررسی کنید.` : 'هیچ قلمی از فایل خوانده نشد. فایل باید همان «فرم پاسخ اکسل» این نامه باشد.')
    } catch { setMsg('این فایل اکسل باز نشد.') }
  }
  const close = () => { if (!dirty || window.confirm('پاسخ ثبت‌نشده از بین می‌رود. بسته شود؟')) onClose() }
  const save = async () => {
    setTried(true)
    if (bad || !date) return
    setBusy(true)
    const done = await cs.answerInquiry(inquiry.id, { replyNo: no.trim(), replyDate: date, note, files }, lines)
    setBusy(false)
    if (done) onClose()
  }
  return (
    <ModalPortal>
      <div className="im-overlay">
        <div className="im-modal fn-form" style={{ maxWidth: 1180 }} role="dialog" aria-modal="true" aria-label="پاسخ انبار کارفرما">
          <div className="im-modal-head"><div><div className="im-modal-title">پاسخ انبار کارفرما به نامهٔ {inquiry.letterNo}</div><p className="im-helper" style={{ margin: 0 }}>برای هر قلم موجودی را بنویسید و مشخص کنید برای این پروژه مناسب است یا نه. مقدار پذیرفته‌شده به فهرست «کالای کارفرما» می‌رود و بقیه برای ابلاغ به پیمانکار می‌ماند.</p></div><button className="im-modal-close" onClick={close} aria-label="بستن">✕</button></div>
          <div className="fn-form-grid">
            <div className="im-field"><label htmlFor="ia-no">شمارهٔ نامهٔ پاسخ</label><LetterField id="ia-no" projectId={projectId} dir="in" value={no} onChange={(x, d) => { setDirty(true); setNo(x); if (d) setDate(d) }} /></div>
            <div className="im-field"><label>تاریخ پاسخ</label><JalaliDateInput value={date} onChange={(v) => { setDirty(true); setDate(v) }} />{tried && !date && <span className="im-err">لازم است</span>}</div>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', margin: '10px 0 8px' }}>
            <button className="im-btn im-btn-sm" onClick={() => { setDirty(true); setLines((xs) => xs.map((l) => (l.available == null ? fillAnswer(l, { available: 0 }, maxOf(l.id)) : l))) }}><CheckCheck size={13} /> بقیه موجود نیست</button>
            <button className="im-btn im-btn-sm" onClick={() => input.current?.click()}><FileUp size={13} /> خواندن فرم پاسخ اکسل</button>
            <input ref={input} type="file" accept=".xlsx,.xls" hidden onChange={(e) => void load(e.target.files?.[0])} />
            {msg && <span className="im-helper" style={{ margin: 0 }} role="status">{msg}</span>}
          </div>
          <div className="mt-answer">
            <table>
              <thead><tr><th>کالا</th><th>استعلام</th><th>موجودی</th><th>مناسب است؟</th><th>پذیرفته‌شده</th><th>انبار</th><th>تست یا اورهال</th><th>توضیح</th></tr></thead>
              <tbody>{lines.map((l) => { const x = mat(l.id), e = tried ? errs.get(l.id) : '', has = (l.available ?? 0) > 0, name = x?.description || x?.materialCode || '—'; return (
                <tr key={l.id} className={e ? 'bad' : ''}>
                  <td><b>{name}</b><small>{goodsText(x)}</small>{e && <span className="im-err" style={{ margin: 0 }}>{e}</span>}</td>
                  <td>{fa(srcOf.get(l.id)!.qty, 2)} {x?.unit}{maxOf(l.id) < srcOf.get(l.id)!.qty && <small>نیاز فعلی {fa(maxOf(l.id), 2)}</small>}</td>
                  <td><span className="mt-answer-qty"><StockInput value={l.available} label={`موجودی ${name}`} onValue={(n) => put(l.id, { available: n })} /></span></td>
                  <td><select aria-label={`مناسب بودن ${name}`} disabled={!has} value={l.suitable == null ? '' : l.suitable ? 'y' : 'n'} onChange={(ev) => put(l.id, { suitable: ev.target.value === '' ? null : ev.target.value === 'y' })}><option value="">—</option><option value="y">مناسب</option><option value="n">نامناسب</option></select></td>
                  <td><span className="mt-answer-qty">{l.suitable ? <DecInput value={l.accepted} label={`پذیرفته‌شده ${name}`} onValue={(n) => put(l.id, { accepted: n })} /> : '—'}</span></td>
                  <td><input aria-label={`انبار ${name}`} disabled={!has} value={l.place} onChange={(ev) => put(l.id, { place: ev.target.value })} /></td>
                  <td>{l.suitable ? <select aria-label={`تست ${name}`} value={l.testNeed} onChange={(ev) => put(l.id, { testNeed: ev.target.value as AnswerLine['testNeed'] })}>{Object.entries(TEST_NEED_FA).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select> : '—'}</td>
                  <td><input aria-label={`توضیح ${name}`} value={l.note} placeholder={l.suitable === false ? 'علت نامناسب بودن' : ''} onChange={(ev) => put(l.id, { note: ev.target.value })} /></td>
                </tr>) })}</tbody>
            </table>
          </div>
          <div className="fn-form-grid" style={{ marginTop: 10 }}>
            <div className="im-field"><label htmlFor="ia-note">توضیح</label><textarea id="ia-note" rows={2} value={note} onChange={(e) => { setDirty(true); setNote(e.target.value) }} /></div>
            <div className="im-field"><label>نامه و مدارک پاسخ</label><DocFiles projectId={projectId} files={files} onChange={(f) => { setDirty(true); setFiles(f) }} /></div>
          </div>
          <div className="fn-form-foot">
            <span className={tried && bad ? 'im-err' : 'im-helper'} style={{ margin: 0, marginInlineEnd: 'auto' }}>{tried && bad ? `${fa(bad)} قلم کامل نیست` : `${fa(taken)} قلم را کارفرما تأمین می‌کند · ${fa(rest)} قلم برای پیمانکار باقی می‌ماند`}</span>
            <button className="im-btn im-btn-ghost" onClick={close}>انصراف</button>
            <button className="im-btn im-btn-primary" disabled={busy} onClick={() => void save()}>{busy && <Loader2 size={13} className="animate-spin" />} ثبت پاسخ</button>
          </div>
        </div>
      </div>
    </ModalPortal>
  )
}

/** Like DecInput, but an empty field (not answered) is not the same as zero (nothing there). */
function StockInput({ value, onValue, label }: { value: number | null; onValue: (n: number | null) => void; label: string }) {
  const read = (t: string) => (t.trim() ? Math.max(0, parseNum(t)) : null)
  const [text, setText] = useState(value == null ? '' : String(value))
  useEffect(() => { if (read(text) !== value) setText(value == null ? '' : String(value)) }, [value]) // eslint-disable-line react-hooks/exhaustive-deps
  return <input dir="ltr" inputMode="decimal" aria-label={label} value={text} onChange={(e) => { setText(e.target.value); onValue(read(e.target.value)) }} />
}
