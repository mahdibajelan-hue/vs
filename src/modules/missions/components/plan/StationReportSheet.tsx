import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeftRight, Camera, Check, CircleSlash, Loader2, Mic, Paperclip, Plus, Square, Trash2, X } from 'lucide-react'
import { asksActions, asksIssues, KIND_LABEL, questionsFor, reportProblems, SEVERITY_LABEL, stationKind, type Severity, type StationAction, type StationIssue, type StationPhoto, type StationReport } from '../../lib/stationReport'
import type { CheckItem, CheckResult, ItemStatus, PlanItem } from '../../lib/visitPlan'
import { removeStationPhoto, saveStationReport, stationPhotoUrl, uploadStationPhoto } from '../../repo/planRepo'
import { preparePhoto } from '../../lib/photo'
import { faNum, shamsi } from '../../lib/fa'
import { useSpeech } from '../useSpeech'
import { useAfterVoice, VoiceNote } from '../VoiceNote'
import { voiceHint } from '../../lib/voiceHint'
import { useMissionStore } from '../../store/useMissionStore'
import { MsModal } from '../MsModal'

const RESULTS: { key: ItemStatus; label: string; tone: string }[] = [
  { key: 'done', label: 'انجام شد', tone: 'var(--ms-good)' },
  { key: 'partial', label: 'ناقص', tone: 'var(--ms-warn)' },
  { key: 'not_done', label: 'انجام نشد', tone: 'var(--ms-bad)' },
]
const CHECKS: { key: CheckResult; label: string }[] = [{ key: 'ok', label: 'درست' }, { key: 'issue', label: 'مشکل دارد' }, { key: 'na', label: 'دیده نشد' }]
const SEVERITIES: Severity[] = ['low', 'medium', 'high', 'critical']

interface Draft { status: ItemStatus; reason: string; checklist: CheckItem[]; answers: Record<string, string>; actions: StationAction[]; issues: StationIssue[]; photos: StationPhoto[] }

/**
 * The report of one station, written right after it: the result, the checklist of the template (each line «درست /
 * مشکل دارد / دیده نشد»), two or three questions that depend on the kind of station, the agreed actions of a meeting or
 * the problems of a field visit, and photos taken with the phone. Every text box has its own microphone. A draft is
 * kept on the device until the report is saved.
 */
export function StationReportSheet({ missionId, item, editable, onClose, onSaved, onMove, onRemove }: {
  missionId: string; item: PlanItem; editable: boolean; onClose: () => void; onSaved: () => void; onMove?: () => void; onRemove?: () => void
}) {
  const ai = useMissionStore((s) => s.ai)
  const kind = item.report?.kind ?? stationKind(item.title, item.stationKey)
  const questions = useMemo(() => questionsFor(kind, item.title), [kind, item.title])
  const draftKey = `ms-st:${item.id}`
  const [d, setD] = useState<Draft>(() => {
    try { const saved = JSON.parse(localStorage.getItem(draftKey) ?? 'null') as Draft | null; if (saved) return saved } catch { /* none */ }
    const r = item.report ?? {}
    return {
      status: item.status === 'skipped' ? 'planned' : item.status, reason: r.reason ?? '', checklist: item.checklist.map((c) => ({ ...c })),
      answers: { ...(r.answers ?? {}) }, actions: r.actions?.length ? r.actions : asksActions(kind) ? [{ what: '', who: '', due: '' }] : [],
      issues: r.issues ?? [], photos: r.photos ?? [],
    }
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [uploading, setUploading] = useState(0)
  const [thumbs, setThumbs] = useState<Record<string, string>>({})
  const camRef = useRef<HTMLInputElement>(null), fileRef = useRef<HTMLInputElement>(null)

  // the draft survives closing the window (or a phone that drops the page)
  useEffect(() => { if (!editable) return; const t = setTimeout(() => { try { localStorage.setItem(draftKey, JSON.stringify(d)) } catch { /* private mode */ } }, 400); return () => clearTimeout(t) }, [d, draftKey, editable])
  useEffect(() => { for (const p of d.photos) if (!thumbs[p.path] && p.mime.startsWith('image/')) stationPhotoUrl(p.path).then((u) => u && setThumbs((t) => ({ ...t, [p.path]: u }))) }, [d.photos, thumbs])

  // ------------------------------------------------------------------ one microphone, pointed at one box at a time
  const [interim, setInterim] = useState('')
  const append = (old: string, add: string) => `${old.trim()}${old.trim() ? ' ' : ''}${add.trim()}`
  const writeTo = (key: string, text: string) => setD((x) => {
    const [k, a] = key.split(':')
    if (k === 'q') return { ...x, answers: { ...x.answers, [a]: append(x.answers[a] ?? '', text) } }
    if (k === 'reason') return { ...x, reason: append(x.reason, text) }
    if (k === 'issue') return { ...x, issues: x.issues.map((i, n) => (n === +a ? { ...i, text: append(i.text, text) } : i)) }
    if (k === 'check') return { ...x, checklist: x.checklist.map((c, n) => (n === +a ? { ...c, note: append(c.note ?? '', text) } : c)) }
    if (k === 'act') return { ...x, actions: x.actions.map((c, n) => (n === +a ? { ...c, what: append(c.what, text) } : c)) }
    return x
  })
  const mission = useMissionStore((s) => (s.bundle?.mission.id === missionId ? s.bundle.mission : null))
  const speech = useSpeech((fin, part, to) => { if (fin) writeTo(to, fin); setInterim(part) }, ai.enhanced, { hint: (to) => voiceHint({
    project: mission?.projectName, places: [mission?.destination, mission?.destinationCity], people: (mission?.visitees ?? []).flatMap((v) => [v.name, v.org]), about: item.title, terms: item.checklist.map((c) => c.text),
    before: to.startsWith('q:') ? d.answers[to.slice(2)] : to.startsWith('issue:') ? d.issues[+to.slice(6)]?.text : '' }) })
  const after = useAfterVoice(speech, () => { void save() })
  const toggleMic = (key: string) => { if (speech.listening && speech.box === key) { speech.stop(); return } setInterim(''); speech.start(key) }
  const live = (key: string) => speech.box === key && (speech.listening || speech.state === 'transcribing')
  const micBtn = (k: string, label: string) => (
    <button key={k} type="button" className={`ms-btn ms-btn-icon ms-st-mic${live(k) ? ' ms-mic-live' : ''}`} disabled={!editable || !speech.supported} onClick={() => toggleMic(k)}
      aria-label={live(k) ? `توقف ضبط «${label}»` : `گفتن «${label}»`} title={speech.supported ? 'گفتن با صدا' : speech.unsupportedReason}>
      {live(k) && speech.state === 'transcribing' ? <Loader2 size={15} className="animate-spin" aria-hidden /> : live(k) ? <Square size={13} aria-hidden /> : <Mic size={15} aria-hidden />}
    </button>
  )
  const shown = (key: string, v: string) => (live(key) && interim ? `${v}${v ? ' ' : ''}${interim}` : v)

  // ------------------------------------------------------------------ photos
  async function addFiles(files: FileList | null) {
    if (!files?.length) return
    setError('')
    for (const f of Array.from(files).slice(0, 10)) {
      setUploading((n) => n + 1)
      try {
        const isImg = f.type.startsWith('image/')
        const blob = isImg ? (await preparePhoto(f)).blob : f
        if (blob.size > 15_000_000) throw new Error('فایل بزرگ‌تر از ۱۵ مگابایت است.')
        const mime = isImg ? 'image/jpeg' : f.type || 'application/octet-stream'
        const path = await uploadStationPhoto(missionId, item.id!, blob, mime)
        setD((x) => ({ ...x, photos: [...x.photos, { path, caption: isImg ? '' : f.name, mime }] }))
      } catch (e) { setError(e instanceof Error ? e.message : String(e)) } finally { setUploading((n) => n - 1) }
    }
  }

  async function save() {
    if (after.wait()) return
    const report: StationReport = {
      kind, answers: Object.fromEntries(Object.entries(d.answers).filter(([, v]) => v.trim())),
      actions: d.actions.filter((a) => a.what.trim()), issues: d.issues.filter((i) => i.text.trim()), photos: d.photos,
      reason: d.status === 'partial' || d.status === 'not_done' ? d.reason.trim() : '',
    }
    const probs = reportProblems(d.status, report)
    if (probs.length) { setError(probs.join(' ')); return }
    setBusy(true); setError('')
    try {
      await saveStationReport(item.id!, d.status, d.checklist, report)
      try { localStorage.removeItem(draftKey) } catch { /* private mode */ }
      onSaved()
    } catch (e) { setError(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
  }

  const ro = !editable
  return (
    <MsModal title={item.title} subtitle={`${KIND_LABEL[kind]} · ${shamsi(item.day)} · ⁨${faNum(item.startTime)}⁩ · ${faNum(item.minutes)} دقیقه`} onClose={onClose} width="max-w-2xl">
      <div className="ms-root ms-st" dir="rtl" style={{ background: 'transparent' }}>
        {item.guidance && <p className="ms-muted text-[12px] leading-6">{item.guidance}</p>}

        {/* ---- the result */}
        <section>
          <h3 className="ms-st-h">نتیجهٔ ایستگاه</h3>
          <div className="ms-st-results" role="radiogroup" aria-label="نتیجهٔ ایستگاه">
            {RESULTS.map((r) => (
              <button key={r.key} type="button" role="radio" aria-checked={d.status === r.key} disabled={ro} className={`ms-st-result${d.status === r.key ? ' is-on' : ''}`} style={{ ['--tone' as string]: r.tone }}
                onClick={() => setD((x) => ({ ...x, status: r.key }))}>
                {r.key === 'done' ? <Check size={16} aria-hidden /> : r.key === 'not_done' ? <X size={16} aria-hidden /> : <CircleSlash size={16} aria-hidden />} {r.label}
              </button>
            ))}
          </div>
          {(d.status === 'partial' || d.status === 'not_done') && (
            <div className="ms-st-row mt-2">
              <textarea className="ms-textarea ms-st-input" rows={2} disabled={ro} placeholder="دلیل (لازم): مثلاً «کارگاه به‌خاطر باران تعطیل بود»" value={shown('reason', d.reason)} onChange={(e) => setD((x) => ({ ...x, reason: e.target.value }))} aria-label="دلیل" />
              {micBtn('reason', 'دلیل')}
            </div>
          )}
        </section>

        {/* ---- the checklist of the template */}
        {d.checklist.length > 0 && (
          <section>
            <h3 className="ms-st-h">چک‌لیست</h3>
            <ul className="flex flex-col gap-2">
              {d.checklist.map((c, i) => (
                <li key={i} className={`ms-st-check${c.result === 'issue' ? ' is-issue' : ''}`}>
                  <span className="min-w-0 flex-1 text-[12.5px] leading-6">{c.text}</span>
                  <span className="ms-seg" role="radiogroup" aria-label={c.text}>
                    {CHECKS.map((k) => <button key={k.key} type="button" role="radio" aria-checked={c.result === k.key} disabled={ro} className={c.result === k.key ? 'is-on' : ''} onClick={() => setD((x) => ({ ...x, checklist: x.checklist.map((y, n) => (n === i ? { ...y, result: y.result === k.key ? null : k.key } : y)) }))}>{k.label}</button>)}
                  </span>
                  {c.result === 'issue' && (
                    <div className="ms-st-row w-full">
                      <input className="ms-input ms-st-input" disabled={ro} placeholder="چه مشکلی؟" value={shown(`check:${i}`, c.note ?? '')} onChange={(e) => setD((x) => ({ ...x, checklist: x.checklist.map((y, n) => (n === i ? { ...y, note: e.target.value } : y)) }))} aria-label={`مشکل «${c.text}»`} />
                      {micBtn(`check:${i}`, c.text)}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* ---- the questions of this kind of station */}
        <section>
          <h3 className="ms-st-h">{KIND_LABEL[kind] === 'جلسه' ? 'جلسه' : 'آنچه دیدید'}</h3>
          <div className="flex flex-col gap-3">
            {questions.map((q) => (
              <label key={q.key} className="flex flex-col gap-1">
                <span className="ms-af-label">{q.label}{q.hint && <span className="ms-muted font-normal"> — {q.hint}</span>}</span>
                {q.numeric ? (
                  <span className="ms-af-num"><input className="ms-input" inputMode="decimal" disabled={ro} value={d.answers[q.key] ?? ''} placeholder="—" onChange={(e) => setD((x) => ({ ...x, answers: { ...x.answers, [q.key]: e.target.value } }))} /><span className="ms-muted">٪</span></span>
                ) : (
                  <span className="ms-st-row">
                    <textarea className="ms-textarea ms-st-input" rows={2} disabled={ro} placeholder="بنویسید یا با میکروفون بگویید" value={shown(`q:${q.key}`, d.answers[q.key] ?? '')} onChange={(e) => setD((x) => ({ ...x, answers: { ...x.answers, [q.key]: e.target.value } }))} />
                    {micBtn(`q:${q.key}`, q.label)}
                  </span>
                )}
              </label>
            ))}
          </div>
        </section>

        {/* ---- a meeting: who does what by when */}
        {asksActions(kind) && (
          <section>
            <h3 className="ms-st-h">تصمیم‌ها و اقدام‌ها</h3>
            <div className="flex flex-col gap-2">
              {d.actions.map((a, i) => (
                <div key={i} className="ms-st-action">
                  <span className="ms-st-row">
                    <input className="ms-input ms-st-input" disabled={ro} placeholder="چه کاری" value={shown(`act:${i}`, a.what)} onChange={(e) => setD((x) => ({ ...x, actions: x.actions.map((y, n) => (n === i ? { ...y, what: e.target.value } : y)) }))} aria-label="چه کاری" />
                    {micBtn(`act:${i}`, 'چه کاری')}
                  </span>
                  <span className="grid grid-cols-[1fr_1fr_auto] gap-2">
                    <input className="ms-input" disabled={ro} placeholder="مسئول" value={a.who} onChange={(e) => setD((x) => ({ ...x, actions: x.actions.map((y, n) => (n === i ? { ...y, who: e.target.value } : y)) }))} aria-label="مسئول" />
                    <input className="ms-input" disabled={ro} placeholder="مهلت (تاریخ)" value={a.due} onChange={(e) => setD((x) => ({ ...x, actions: x.actions.map((y, n) => (n === i ? { ...y, due: e.target.value } : y)) }))} aria-label="مهلت" />
                    {!ro && <button type="button" className="ms-btn ms-btn-ghost ms-btn-icon" aria-label="حذف ردیف" onClick={() => setD((x) => ({ ...x, actions: x.actions.filter((_, n) => n !== i) }))}><Trash2 size={14} aria-hidden /></button>}
                  </span>
                </div>
              ))}
              {!ro && d.actions.length < 8 && <button type="button" className="ms-btn ms-btn-ghost ms-btn-sm self-start" onClick={() => setD((x) => ({ ...x, actions: [...x.actions, { what: '', who: '', due: '' }] }))}><Plus size={13} aria-hidden /> اقدام دیگر</button>}
            </div>
          </section>
        )}

        {/* ---- a field visit / a review: the problems, with their severity */}
        {asksIssues(kind) && (
          <section>
            <h3 className="ms-st-h">مشکلات {d.issues.length > 0 && <span className="ms-muted text-[11px] font-normal">({faNum(d.issues.length)})</span>}</h3>
            <div className="flex flex-col gap-2">
              {d.issues.map((it, i) => (
                <div key={i} className="ms-st-issue">
                  <span className="ms-st-row">
                    <input className="ms-input ms-st-input" disabled={ro} placeholder="چه مشکلی دیدید؟" value={shown(`issue:${i}`, it.text)} onChange={(e) => setD((x) => ({ ...x, issues: x.issues.map((y, n) => (n === i ? { ...y, text: e.target.value } : y)) }))} aria-label="مشکل" />
                    {micBtn(`issue:${i}`, 'مشکل')}
                  </span>
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="ms-muted text-[11px]">شدت:</span>
                    <span className="ms-seg" role="radiogroup" aria-label="شدت">
                      {SEVERITIES.map((s) => <button key={s} type="button" role="radio" aria-checked={it.severity === s} disabled={ro} className={`${it.severity === s ? 'is-on' : ''} sev-${s}`} onClick={() => setD((x) => ({ ...x, issues: x.issues.map((y, n) => (n === i ? { ...y, severity: s } : y)) }))}>{SEVERITY_LABEL[s]}</button>)}
                    </span>
                    {!ro && <button type="button" className="ms-btn ms-btn-ghost ms-btn-icon" aria-label="حذف مشکل" onClick={() => setD((x) => ({ ...x, issues: x.issues.filter((_, n) => n !== i) }))}><Trash2 size={14} aria-hidden /></button>}
                  </span>
                </div>
              ))}
              {!ro && <button type="button" className="ms-btn ms-btn-ghost ms-btn-sm self-start" onClick={() => setD((x) => ({ ...x, issues: [...x.issues, { text: '', severity: 'medium' }] }))}><Plus size={13} aria-hidden /> ثبت مشکل</button>}
            </div>
          </section>
        )}

        {/* ---- photos and files */}
        <section>
          <h3 className="ms-st-h">عکس و مدرک {item.evidence.length > 0 && <span className="ms-muted text-[11px] font-normal">— لازم: {item.evidence.join('، ')}</span>}</h3>
          <div className="ms-st-photos">
            {d.photos.map((p) => (
              <figure key={p.path} className="ms-st-photo">
                {thumbs[p.path] ? <img src={thumbs[p.path]} alt={p.caption || 'عکس ایستگاه'} /> : <span className="ms-st-file"><Paperclip size={18} aria-hidden />{p.caption}</span>}
                {!ro && <button type="button" className="ms-st-photo-x" aria-label="حذف عکس" onClick={() => { setD((x) => ({ ...x, photos: x.photos.filter((y) => y.path !== p.path) })); removeStationPhoto(p.path) }}><X size={13} aria-hidden /></button>}
              </figure>
            ))}
            {uploading > 0 && <span className="ms-st-photo ms-st-file"><Loader2 size={18} className="animate-spin" aria-label="در حال بارگذاری" /></span>}
          </div>
          {!ro && (
            <div className="mt-2 flex flex-wrap gap-2">
              <button type="button" className="ms-btn ms-btn-sm" onClick={() => camRef.current?.click()}><Camera size={14} aria-hidden /> عکس با دوربین</button>
              <button type="button" className="ms-btn ms-btn-ghost ms-btn-sm" onClick={() => fileRef.current?.click()}><Paperclip size={14} aria-hidden /> انتخاب عکس یا فایل</button>
              <input ref={camRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { addFiles(e.target.files); e.target.value = '' }} />
              <input ref={fileRef} type="file" accept="image/*,application/pdf" multiple hidden onChange={(e) => { addFiles(e.target.files); e.target.value = '' }} />
            </div>
          )}
        </section>

        {item.note && <p className="ms-cal-note">{faNum(item.note)}</p>}
        {editable && (speech.busy || speech.error) && <p className="ms-muted text-[11.5px] leading-6"><VoiceNote speech={speech} /></p>}
        {error && <p role="alert" className="text-[12px]" style={{ color: 'var(--ms-bad)' }}>{error}</p>}

        {editable && (
          <div className="ms-st-foot">
            <button type="button" className="ms-btn ms-btn-primary" disabled={busy || after.waiting || uploading > 0} onClick={save}>{busy || after.waiting ? <Loader2 size={15} className="animate-spin" aria-hidden /> : <Check size={15} aria-hidden />} ثبت گزارش ایستگاه</button>
            {onMove && <button type="button" className="ms-btn ms-btn-ghost ms-btn-sm" onClick={onMove}><ArrowLeftRight size={13} aria-hidden /> جابجایی</button>}
            {onRemove && <button type="button" className="ms-btn ms-btn-ghost ms-btn-sm" style={{ color: 'var(--ms-bad)' }} onClick={onRemove}><Trash2 size={13} aria-hidden /> حذف از برنامه</button>}
          </div>
        )}
      </div>
    </MsModal>
  )
}
