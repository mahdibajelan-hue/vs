import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, ArrowRight, Check, Loader2, Mic, MicOff, Moon, Pencil, Save, Trash2 } from 'lucide-react'
import { useMissionStore } from '../../store/useMissionStore'
import { NONE, useTravelStore } from '../../store/useTravelStore'
import { useSpeech } from '../useSpeech'
import { useAfterVoice, VoiceNote } from '../VoiceNote'
import { voiceHint } from '../../lib/voiceHint'
import { faNum, shamsiLong } from '../../lib/fa'
import { NIGHTLY_PROMPTS, tehranToday, tripDays, type NightlyField } from '../../lib/dailyLogs'
import { deleteDailyLog, saveDailyLog, type DailyLog, type DailyLogDraft } from '../../repo/travelRepo'
import type { Mission } from '../../types'
import { Card, Pill, SectionHead } from '../ui'

const WRITABLE = ['approved', 'debrief', 'revision_requested']
const blank = (day: string): DailyLogDraft => ({ day, done: '', meetings: '', issues: '', decisions: '', tomorrow: '', voice: false })

/**
 * «گزارش شبانه»: during the trip, one short guided conversation per night — five prompts, one at a time, answered by
 * voice or typing. One entry per day, editable. A reminder appears in the kartabl from 20:00 Tehran time; at the end of
 * the trip the entries pre-fill the debrief so it only asks for what is missing.
 */
export function DailyLogCard({ m, canWrite }: { m: Mission; canWrite: boolean }) {
  const logs = useTravelStore((s) => (s.missionId === m.id ? s.data?.dailyLogs ?? NONE : NONE))
  const run = useTravelStore((s) => s.run)
  const ai = useMissionStore((s) => s.ai)
  const days = useMemo(() => tripDays(m.startDate, m.endDate), [m.startDate, m.endDate])
  const today = tehranToday()
  const defaultDay = days.includes(today) ? today : [...days].reverse().find((d) => d <= today) ?? days[0]
  const [day, setDay] = useState(defaultDay)
  const saved = logs.find((l) => l.day === day) ?? null
  const [draft, setDraft] = useState<DailyLogDraft>(() => (saved ? fromLog(saved) : blank(day)))
  const [step, setStep] = useState(0)
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [interim, setInterim] = useState('')
  const writable = canWrite && WRITABLE.includes(m.status)
  const open = writable && (editing || !saved)

  // switching the day (or a reload) starts from what is saved for that day
  useEffect(() => { setDraft(saved ? fromLog(saved) : blank(day)); setStep(0); setEditing(false) }, [day, saved?.updatedAt]) // eslint-disable-line react-hooks/exhaustive-deps

  const field = NIGHTLY_PROMPTS[step].key
  // a piece goes to the question it was spoken for, also when the next question is already on the screen
  const speech = useSpeech((finalChunk, partial, to) => {
    const [of, box] = to.split('|'), k = box as NightlyField
    if (finalChunk) setDraft((d) => (d.day !== of ? d : { ...d, [k]: `${d[k]}${d[k] && !/\s$/.test(d[k]) ? ' ' : ''}${finalChunk.trim()}`, voice: true }))
    setInterim(partial)
  }, ai.enhanced, { hint: (to) => voiceHint({ project: m.projectName, places: [m.destination, m.destinationCity], people: [...m.visitees.flatMap((v) => [v.name, v.org]), ...m.companions], about: NIGHTLY_PROMPTS.find((p) => p.key === to.split('|')[1])?.q, before: draft[to.split('|')[1] as NightlyField] }) })
  const after = useAfterVoice(speech, () => { void save() })
  const stopMic = () => { if (speech.listening) speech.stop() }

  async function save() {
    if (after.wait()) return
    setBusy(true)
    const ok = await run(() => saveDailyLog(m.id, draft))
    setBusy(false)
    if (ok) { setEditing(false); setStep(0) }
  }

  const answered = NIGHTLY_PROMPTS.filter((p) => draft[p.key].trim()).length
  return (
    <Card className="p-5">
      <SectionHead eyebrow="در طول سفر" title="گزارش شبانه" sub="هر شب چند دقیقه: پنج پرسش کوتاه، با صدا یا نوشتن. در پایان سفر، گزارش بازدید از همین یادداشت‌ها پیش‌پر می‌شود و فقط کمبودها پرسیده می‌شود." action={<Moon size={16} className="ms-muted" aria-hidden />} />

      <div className="ms-days" role="tablist" aria-label="روزهای مأموریت">
        {days.map((d, i) => {
          const has = logs.some((l) => l.day === d)
          return (
            <button key={d} role="tab" aria-selected={d === day} className={`ms-day ${d === day ? 'is-on' : ''} ${has ? 'is-done' : ''}`} disabled={d > today && !has} onClick={() => { stopMic(); setDay(d) }}>
              <span>روز {faNum(i + 1)}</span>
              <b>{shamsiLong(d).split(' ').slice(0, 2).join(' ')}</b>
              {has && <Check size={12} aria-label="ثبت شده" />}
            </button>
          )
        })}
      </div>

      {open ? (
        <div className="mt-4">
          <div className="mb-2 flex items-center justify-between gap-2 text-[11.5px]">
            <span className="ms-muted">پرسش {faNum(step + 1)} از {faNum(NIGHTLY_PROMPTS.length)}</span>
            <span className="ms-nightly-dots" aria-hidden>{NIGHTLY_PROMPTS.map((p, i) => <i key={p.key} className={`${i === step ? 'is-on' : ''} ${draft[p.key].trim() ? 'is-done' : ''}`} />)}</span>
          </div>
          <div key={step} className="ms-nightly-q">
            <label htmlFor="nightly-answer" className="block text-[14px] font-extrabold leading-7">{NIGHTLY_PROMPTS[step].q}</label>
            <p className="ms-muted mb-2 text-[11.5px]">{NIGHTLY_PROMPTS[step].hint}</p>
            <div className="flex items-start gap-2">
              <textarea id="nightly-answer" className="ms-textarea flex-1" style={{ minHeight: 88 }} value={draft[field]} onChange={(e) => setDraft({ ...draft, [field]: e.target.value })}
                placeholder={speech.listening ? 'در حال گوش دادن… صحبت کنید' : 'بنویسید یا با میکروفون بگویید…'}
                onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); if (step < NIGHTLY_PROMPTS.length - 1) { stopMic(); setStep(step + 1) } else void save() } }} />
              <button type="button" className={`ms-btn ms-btn-icon ${speech.listening ? 'ms-mic-live' : ''}`} onClick={() => (speech.listening ? speech.stop() : speech.start(`${day}|${field}`))}
                disabled={!speech.supported || after.waiting} aria-label={speech.listening ? 'توقف ضبط' : 'پاسخ صوتی'} title={speech.supported ? 'پاسخ صوتی (فارسی)' : speech.unsupportedReason}>
                {speech.state === 'transcribing' ? <Loader2 size={18} className="animate-spin" aria-hidden /> : speech.supported ? <Mic size={18} aria-hidden /> : <MicOff size={18} aria-hidden />}
              </button>
            </div>
            <p className="ms-muted mt-1 min-h-5 text-[11px]"><VoiceNote speech={speech} interim={interim} /></p>
          </div>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <span className="ms-muted text-[11.5px]">{faNum(answered)} از {faNum(NIGHTLY_PROMPTS.length)} پاسخ داده شده{draft.voice ? ' · با صدا' : ''}</span>
            <div className="flex flex-wrap gap-2">
              {step > 0 && <button className="ms-btn ms-btn-sm" onClick={() => { stopMic(); setStep(step - 1) }}><ArrowRight size={14} aria-hidden /> قبلی</button>}
              {step < NIGHTLY_PROMPTS.length - 1
                ? <button className="ms-btn ms-btn-sm ms-btn-primary" onClick={() => { stopMic(); setStep(step + 1) }}>{draft[field].trim() ? 'بعدی' : 'رد شدن'} <ArrowLeft size={14} aria-hidden /></button>
                : <button className="ms-btn ms-btn-sm ms-btn-primary" disabled={busy || after.waiting || (!answered && !speech.busy)} onClick={save}>{after.waiting ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <Save size={14} aria-hidden />} ثبت گزارش {day === today ? 'امشب' : 'این روز'}</button>}
              {saved && <button className="ms-btn ms-btn-sm ms-btn-ghost" onClick={() => { stopMic(); setEditing(false) }}>انصراف</button>}
            </div>
          </div>
        </div>
      ) : saved ? (
        <div className="mt-4">
          <dl className="flex flex-col gap-2 text-[12.5px] leading-7">
            {NIGHTLY_PROMPTS.filter((p) => saved[p.key].trim()).map((p) => <div key={p.key}><dt className="ms-muted text-[11px] font-bold">{p.q}</dt><dd className="whitespace-pre-line">{saved[p.key]}</dd></div>)}
          </dl>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {saved.voice && <Pill tone="info"><Mic size={11} aria-hidden /> با صدا</Pill>}
            {writable && <button className="ms-btn ms-btn-sm" onClick={() => setEditing(true)}><Pencil size={13} aria-hidden /> ویرایش</button>}
            {writable && <button className="ms-btn ms-btn-sm ms-btn-ghost" disabled={busy} onClick={async () => { if (confirm('گزارش این روز حذف شود؟')) { setBusy(true); await run(() => deleteDailyLog(saved.id)); setBusy(false) } }}><Trash2 size={13} aria-hidden /> حذف</button>}
          </div>
        </div>
      ) : (
        <p className="ms-muted mt-4 text-[12.5px]">برای این روز گزارشی ثبت نشده است.</p>
      )}
    </Card>
  )
}

function fromLog(l: DailyLog): DailyLogDraft {
  const pick = (k: NightlyField) => l[k] ?? ''
  return { day: l.day, done: pick('done'), meetings: pick('meetings'), issues: pick('issues'), decisions: pick('decisions'), tomorrow: pick('tomorrow'), voice: l.voice }
}
