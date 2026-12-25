import { useDeferredValue, useMemo, useState } from 'react'
import { FileText, Loader2, PenLine, Printer, Send } from 'lucide-react'
import { ModalPortal } from '../../../components/common/ModalPortal'
import { JalaliDateInput } from '../../../components/common/JalaliDateInput'
import { openPrintDocument } from '../../../lib/printWindow'
import { loadMySignature } from '../../../lib/userSignature'
import { sha256Hex } from '../../../lib/esign'
import { useAuthStore } from '../../../store/useAuthStore'
import { downloadWord, paperPdfBlob } from '../../office/lib/paperShell'
import { useCorStore } from '../store/useCorStore'
import { corLetterHtml, letterUrl } from '../lib/letterPaper'
import { ccRows, ccText, DEFAULT_LAYOUT, HONORS, contacts, dressed, missing, recipientLines, signersOf, slogansOn } from '../lib/model'
import type { CorLetter, LetterDraft, LetterText } from '../types'
import { BodyField } from './BodyField'
import { English, ENGLISH_FILE } from './English'
import { Files } from './Files'
import { learn } from '../lib/corAi'
import { swaps } from '../lib/phrases'
import { LetterLook } from './LetterLook'
import { todayTehran } from '../../../lib/today'
import { Copies } from './Copies'
import { LetterRef } from './LetterRef'
import { PeoplePick, useProjectPeople } from './PeoplePick'

/** Writing one letter, with its paper beside it. The number is given at the moment of signing; until then the paper says «پیش‌نویس». */
export function LetterEditor({ projectId, project, letter, text, start, onClose }: { projectId: string; project: string; letter: CorLetter | null; text: LetterText | null; start?: Partial<LetterDraft>; onClose: (issued?: string) => void }) {
  const cs = useCorStore()
  const me = useAuthStore((s) => s.profile)
  const signers = signersOf(cs.people, projectId)
  const def = cs.templates.find((t) => t.isDefault) ?? cs.templates[0]
  // a new letter written in the days of an occasion carries its slogan, unless the writer takes it off
  const occasion = slogansOn(cs.slogans ?? [], todayTehran())[0]?.text
  const [l, setL] = useState<LetterDraft>(() => letter && text ? { ...letter, ...text } : {
    dir: 'out', letterDate: null, toHonor: 'جناب آقای', toName: '', toTitle: '', toOrg: '', fromName: '', fromTitle: '', fromOrg: '', subject: def?.preset.subject ?? '', body: def?.preset.body ?? '', cc: def?.preset.cc ?? '', attachNote: '', attachments: [], templateId: def?.id ?? null,
    signerId: signers.some((p) => p.userId === me?.id) ? me!.id : signers.length === 1 ? signers[0].userId : null, secret: false, urgent: false, replyBy: null, replyTo: null, follows: null, theirNo: '', theirDate: null, filePath: null, look: occasion ? { top: occasion } : {}, ...start })
  const [id, setId] = useState(letter?.id ?? null)
  const [busy, setBusy] = useState('')
  const [dirty, setDirty] = useState(false)
  const team = useProjectPeople(projectId), served = l.toUsers ?? []
  /** the addressee's account: his name and position come onto the letter where nothing was written */
  const serve = (ids: string[]) => { const p = ids.length === 1 ? team.find((x) => x.id === ids[0]) : undefined; put({ toUsers: ids, ...(p && !l.toName.trim() ? { toName: p.name, ...(!l.toTitle.trim() ? { toTitle: p.title } : {}) } : {}) }) }
  const [english, setEnglish] = useState(false), [translated, setTranslated] = useState<string | null>(null)
  const put = (p: Partial<LetterDraft>) => { setDirty(true); setL((x) => ({ ...x, ...p })) }
  const base = cs.templates.find((t) => t.id === l.templateId)?.layout ?? def?.layout ?? DEFAULT_LAYOUT, layout = useMemo(() => dressed(base, l.look), [base, l.look])
  const signer = signers.find((p) => p.userId === l.signerId), signerName = l.signerId ? cs.names.get(l.signerId)?.name ?? '' : ''
  const noOf = (x: string | null) => cs.letters.find((y) => y.id === x)
  const refNo = (x: string | null) => { const y = noOf(x); return y ? y.dir === 'in' ? y.theirNo || y.no : y.no : undefined }
  const paper = { ...l, status: 'draft' as const, no: letter?.no ?? '', letterDate: letter?.letterDate ?? null, fromName: signerName, fromTitle: signer?.signTitle || (l.signerId ? cs.names.get(l.signerId)?.title ?? '' : ''), replyNo: refNo(l.replyTo), followNo: refNo(l.follows) }
  const shown = useDeferredValue({ paper, layout })
  const preview = useMemo(() => corLetterHtml(shown.paper, shown.layout, { project }), [shown.paper, shown.layout, project]) // eslint-disable-line react-hooks/exhaustive-deps
  const lack = missing(l), known = useMemo(() => contacts(cs.letters), [cs.letters])
  const iSign = !!me && l.signerId === me.id && !!signer, waiting = letter?.status === 'to_sign'
  const guard = async (k: string, f: () => Promise<void>) => { setBusy(k); try { await f() } catch (e) { window.alert(`انجام نشد: ${e instanceof Error ? e.message : String(e)}`) } finally { setBusy('') } }
  const save = async () => { if (id && !dirty) return id; const r = await cs.save(projectId, id, l); if (r) { setId(r); setDirty(false) } return r }
  const send = () => guard('send', async () => { const x = await save(); if (x && await cs.step(x, 'send')) onClose() })
  const sign = () => guard('sign', async () => {
    const blank = /\[[^\]\n]{1,40}\]/.exec(l.body)?.[0]
    if (blank && !window.confirm(`جای «${blank}» در متن هنوز پر نشده است. با همین وضع صادر شود؟`)) return
    if (!window.confirm('نامه با نام و امضای شما شماره بخورد و صادر شود؟ پس از صدور، متن آن قفل می‌شود.')) return
    const mine = await loadMySignature()
    if (!mine && !window.confirm('نمونه‌امضای شما در پروفایل ثبت نشده است و جای امضا خالی می‌ماند. ادامه می‌دهید؟')) return
    const x = await save()
    if (!x) return
    const g = await cs.signBegin(x)
    if (!g) return
    const pdf = await paperPdfBlob(corLetterHtml({ ...paper, status: 'issued', no: g.no, letterDate: g.letterDate, fromName: g.fromName, fromTitle: g.fromTitle || paper.fromTitle }, layout, { project, url: letterUrl(g.code, g.check), sign: mine, mode: 'pdf' }), { title: `${g.no} — ${l.subject}`, subject: l.subject })
    const path = await cs.upload(projectId, new File([pdf], 'letter.pdf', { type: 'application/pdf' }))
    if (path && await cs.signFinish(x, path, await sha256Hex(await pdf.arrayBuffer()), layout)) { if (text && letter?.createdBy !== me?.id) learn(swaps(text.body, l.body).map((s) => ({ ...s, ok: true }))); onClose(x) }
  })
  const close = () => { if (!dirty || window.confirm('تغییرات ذخیره‌نشدهٔ نامه از بین می‌رود. بسته شود؟')) onClose() }
  const spin = (k: string, icon: React.ReactNode) => (busy === k ? <Loader2 size={13} className="animate-spin" /> : icon)
  const pickTemplate = (tid: string) => {
    const t = cs.templates.find((x) => x.id === tid), old = cs.templates.find((x) => x.id === l.templateId)
    // the words of the template come only where nothing of one's own was written
    const fill = (k: 'subject' | 'body' | 'cc') => (!l[k].trim() || l[k] === old?.preset[k] ? { [k]: t?.preset[k] ?? '' } : {})
    put({ templateId: tid || null, ...fill('subject'), ...fill('body'), ...fill('cc') })
  }
  return (
    <ModalPortal className="cor-root">
      <div className="im-overlay">
        <div className="im-modal fn-form cor-wide" role="dialog" aria-modal="true" aria-label="نامهٔ صادره">
          <div className="im-modal-head"><div><div className="im-modal-title">{waiting ? 'نامهٔ منتظر امضا' : letter ? 'ادامهٔ نامه' : 'نامهٔ جدید'}</div><p className="im-helper" style={{ margin: 0 }}>{letter?.no ? `شمارهٔ ${letter.no} برای این نامه رزرو شده است.` : 'شماره و تاریخ هنگام امضا خودکار درج می‌شود.'}</p></div><button className="im-modal-close" onClick={close} aria-label="بستن">✕</button></div>
          {letter?.returnNote && <p className="cor-note is-warn"><b>علت برگشت:</b> {letter.returnNote}</p>}
          <div className="cor-split">
            <div className="cor-form">
              <div className="fn-form-grid">
                <div className="im-field"><label htmlFor="ce-t">الگو</label><select id="ce-t" value={l.templateId ?? ''} onChange={(e) => pickTemplate(e.target.value)}>{!cs.templates.length && <option value="">سربرگ پیش‌فرض</option>}{cs.templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></div>
                <div className="im-field"><label htmlFor="ce-s">امضاکننده</label><select id="ce-s" value={l.signerId ?? ''} disabled={waiting} onChange={(e) => put({ signerId: e.target.value || null })}><option value="">انتخاب کنید</option>{signers.map((p) => <option key={p.id} value={p.userId}>{cs.names.get(p.userId)?.name}{p.signTitle ? ` · ${p.signTitle}` : ''}</option>)}</select>{!signers.length && <span className="im-err">برای این پروژه امضاکنندهٔ مجاز تعیین نشده است (تنظیمات مکاتبات).</span>}</div>
              </div>
              <fieldset className="cor-set"><legend>گیرنده</legend>
                {known.length > 0 && !letter && <div className="im-field"><label htmlFor="ce-k">از نامه‌های قبلی</label><select id="ce-k" value="" onChange={(e) => { const k = known[Number(e.target.value)]; if (k) put(k) }}><option value="">انتخاب گیرندهٔ قبلی…</option>{known.slice(0, 60).map((k, i) => <option key={i} value={i}>{recipientLines(k).join('، ')}</option>)}</select></div>}
                <div className="fn-form-grid">
                  <div className="im-field"><label htmlFor="ce-h">عنوان احترام</label><select id="ce-h" value={l.toHonor} onChange={(e) => put({ toHonor: e.target.value })}>{[...new Set([...HONORS, l.toHonor])].map((h) => <option key={h} value={h}>{h || 'بدون عنوان'}</option>)}</select></div>
                  <div className="im-field"><label htmlFor="ce-n">نام و نام خانوادگی</label><input id="ce-n" value={l.toName} onChange={(e) => put({ toName: e.target.value })} /></div>
                  <div className="im-field"><label htmlFor="ce-p">سمت</label><input id="ce-p" value={l.toTitle} placeholder="مثلاً مدیر محترم پروژه" onChange={(e) => put({ toTitle: e.target.value })} /></div>
                  <div className="im-field"><label htmlFor="ce-o">سازمان</label><input id="ce-o" value={l.toOrg} onChange={(e) => put({ toOrg: e.target.value })} /></div>
                </div>
                <details className="cor-serve" open={served.length > 0 || undefined}><summary>گیرنده در سامانه{served.length > 0 && `: ${served.map((id) => cs.names.get(id)?.name ?? '—').join('، ')}`}</summary>
                  <p className="im-helper" style={{ marginTop: 0 }}>با امضای نامه، در کارتابل این اشخاص قرار می‌گیرد و زمان رسیدن، باز شدن و اعلام وصول آن ثبت می‌شود.</p>
                  <PeoplePick list={team.filter((p) => p.id !== l.signerId)} value={served} onChange={serve} /></details>
              </fieldset>
              <LetterLook base={base} look={l.look ?? {}} slogans={slogansOn(cs.slogans ?? [], todayTehran())} onChange={(look) => put({ look })} />
              <div className="im-field"><label htmlFor="ce-j">موضوع</label><input id="ce-j" value={l.subject} onChange={(e) => put({ subject: e.target.value })} /></div>
              <BodyField id="ce-b" label="متن نامه" rows={10} value={l.body} secret={l.secret} onChange={(body) => put({ body })}
                check={{ projectId, to: [l.toTitle, l.toOrg].filter((x) => x.trim()).join('، '), answers: l.replyTo ? noOf(l.replyTo) ?? null : null, onEnglish: () => setEnglish((x) => !x), onSubject: (subject) => put({ subject }), subject: l.subject, around: { opening: layout.opening, closing: layout.closing, attached: l.attachments.length > 0 || !!l.attachNote.trim(), refers: !!(l.replyTo || l.follows), replyBy: !!l.replyBy } }}>
                هر سطر یک پاراگراف است. سطر با «- » یا «۱. » فهرست می‌شود. {layout.opening && `«${layout.opening}»`} {layout.closing && `و «${layout.closing}»`} خودکار می‌آید.
              </BodyField>
              {english && !l.secret && <English projectId={projectId} subject={l.subject} to={recipientLines(l).join('\n')} body={l.body} layout={layout} onClose={() => setEnglish(false)} onAttach={(f) => { setTranslated(l.body); put({ attachments: [...l.attachments.filter((a) => a.name !== ENGLISH_FILE), f] }) }} />}
              {translated !== null && translated !== l.body && l.attachments.some((a) => a.name === ENGLISH_FILE) && <p className="cor-note is-warn">متن فارسی پس از پیوست کردن نسخهٔ انگلیسی تغییر کرده است؛ آن را دوباره بسازید.</p>}
              <Copies rows={ccRows(l)} people={team} addressees={served} onChange={(rows) => put({ ccList: rows, cc: ccText(rows) })} />
              <div className="fn-form-grid">
                <LetterRef label="در پاسخ به" projectId={projectId} value={l.replyTo} onChange={(replyTo) => put({ replyTo })} dir="in" />
                <LetterRef label="پیرو" projectId={projectId} value={l.follows} onChange={(follows) => put({ follows })} />
                <div className="im-field"><label>مهلت پاسخ</label><JalaliDateInput value={l.replyBy ?? ''} onChange={(v) => put({ replyBy: v || null })} /></div>
                <div className="im-field"><label htmlFor="ce-a">شرح پیوست روی نامه</label><input id="ce-a" value={l.attachNote} placeholder={l.attachments.length ? 'دارد' : 'ندارد'} onChange={(e) => put({ attachNote: e.target.value })} /></div>
              </div>
              <Files projectId={projectId} files={l.attachments} onChange={(attachments) => put({ attachments })} />
              <div className="cor-checks"><label><input type="checkbox" checked={l.urgent} onChange={(e) => put({ urgent: e.target.checked })} /> فوری</label><label title="فقط نویسنده، امضاکننده، افراد ارجاع‌شده و دارندگان دسترسی محرمانه آن را می‌بینند"><input type="checkbox" checked={l.secret} onChange={(e) => put({ secret: e.target.checked })} /> محرمانه</label></div>
            </div>
            <iframe title="پیش‌نمایش نامه" srcDoc={preview} sandbox="allow-same-origin" />
          </div>
          <div className="fn-form-foot">
            {lack.length > 0 && <span className="im-helper" style={{ margin: 0, marginInlineEnd: 'auto' }}>لازم است: {lack.join('، ')}</span>}
            <button className="im-btn im-btn-ghost" onClick={() => openPrintDocument(preview, { print: true, delay: 700 })}><Printer size={13} /> چاپ</button>
            <button className="im-btn im-btn-ghost" onClick={() => downloadWord(corLetterHtml(paper, layout, { project, mode: 'word' }), l.subject || 'letter')}><FileText size={13} /> Word</button>
            <button className="im-btn" disabled={!!busy} onClick={() => void guard('save', async () => { if (await save()) onClose() })}>{spin('save', null)} {waiting ? 'ذخیره' : 'ذخیرهٔ پیش‌نویس'}</button>
            {!iSign && !waiting && <button className="im-btn im-btn-primary" disabled={!!busy || lack.length > 0} onClick={() => void send()}>{spin('send', <Send size={13} />)} ارسال برای امضا</button>}
            {iSign && <button className="im-btn im-btn-primary" disabled={!!busy || lack.length > 0} onClick={() => void sign()}>{spin('sign', <PenLine size={13} />)} امضا و صدور</button>}
          </div>
        </div>
      </div>
    </ModalPortal>
  )
}
