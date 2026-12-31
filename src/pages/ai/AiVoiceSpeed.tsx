import { useState } from 'react'
import { Gauge, Loader2, Mic } from 'lucide-react'
import { supabase } from '../../lib/supabaseClient'
import { blobToSound } from '../../modules/missions/lib/wav'
import sample from './voice-sample.mp3?url'

const sec = (ms: number) => (ms / 1000).toLocaleString('fa-IR', { maximumFractionDigits: 1, minimumFractionDigits: 1 })
interface Go { /** there and back */ all: number; /** the model alone */ model: number | null; text: string; err: string }

type Mine = { step: 'rec' | 'send' } | { step: 'done'; url: string; /** loudness of the recording, 0…1 */ loud: number; plain: string; told: string; err: string; sound?: { audio: string; mime: string } }
const TALK = 8000, HINT = 'موضوع: گزارش پیشرفت عملیات اجرایی\nنام‌ها: پیمانکار، ایستگاه تقویت فشار گاز، دستگاه نظارت، مشاور کارفرما، خط لولهٔ ۴۸ اینچ'
const ask = async (sound: { audio: string; mime: string }, hint?: string) => {
  const { data, error } = await supabase.functions.invoke('mission-ai', { body: { task: 'transcribe', payload: { ...sound, lang: 'fa', ...(hint ? { hint, place: 'letters' } : {}) } } })
  const d = data as { available?: boolean; text?: string; error?: string; detail?: string } | null
  if (error) throw new Error('سرور پاسخ نداد'); if (!d?.available) throw new Error('تبدیل صدا روی سرور فعال نیست'); if (d.error) throw new Error(d.detail ?? d.error)
  return d.text ?? ''
}
type Try = { text?: string; failed?: number; ms?: number } | null
/** The same recording given to every model of the service that hears, one after the other: the only fair way to choose one for Persian. */
function Compare({ sound }: { sound: { audio: string; mime: string } }) {
  const [rows, setRows] = useState<{ name: string; now: boolean; r: Try }[]>([]), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const call = async (body: object) => { const { data, error } = await supabase.functions.invoke('ai-status', { body }); if (error) throw error; return data }
  const run = async () => {
    setBusy(true); setErr(''); setRows([])
    try {
      const { now, names } = await call({ task: 'voices' }) as { now: string; names: string[] }
      setRows(names.map((name) => ({ name, now: name === now, r: null })))
      for (const name of names) { const r = await call({ task: 'voice', model: name, ...sound }).catch(() => ({ failed: 0 })) as Try; setRows((v) => v.map((x) => (x.name === name ? { ...x, r } : x))) }
    } catch { setErr('فهرست مدل‌ها از سرور خوانده نشد؛ چند دقیقه بعد دوباره امتحان کنید.') }
    setBusy(false)
  }
  const say = (r: Try) => (!r ? 'در نوبت…' : r.failed !== undefined ? (r.failed === 429 ? 'سرویس شلوغ بود' : r.failed ? `در این سرویس در دسترس نیست (${r.failed})` : 'پاسخ نداد') : `«${r.text || 'چیزی ننوشت'}»`)
  return <div>
    <button type="button" className="ai-try" disabled={busy} onClick={() => void run()}>{busy ? <Loader2 size={15} className="animate-spin" aria-hidden /> : <Gauge size={15} aria-hidden />} {busy ? 'در حال مقایسه…' : 'مقایسهٔ همهٔ مدل‌ها با همین صدا'}</button>
    {err && <p role="alert">{err}</p>}
    {rows.length > 0 && <ul className="ai-heard" aria-live="polite">{rows.map((x) => <li key={x.name}><span><bdi dir="ltr">{x.name}</bdi>{x.now && ' (مدل فعلی)'}{x.r?.ms !== undefined && x.r.failed === undefined && ` — ${(x.r.ms / 1000).toLocaleString('fa-IR', { maximumFractionDigits: 1 })} ثانیه`}</span><p>{say(x.r)}</p></li>)}</ul>}
  </div>
}
/** The person's own voice, along the way every dictation goes: which step fails (microphone, server, model) is said, and the recording can be played back. */
function OwnVoice() {
  const [m, setM] = useState<Mine | null>(null)
  const run = async () => {
    if (m?.step === 'done') URL.revokeObjectURL(m.url)
    let stream: MediaStream
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } }) } catch { setM({ step: 'done', url: '', loud: 0, plain: '', told: '', err: 'میکروفون در دسترس نیست؛ اجازهٔ آن را در مرورگر بررسی کنید.' }); return }
    setM({ step: 'rec' })
    const rec = new MediaRecorder(stream), chunks: Blob[] = [], over = new Promise<void>((ok) => { rec.onstop = () => ok() })
    rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data) }
    rec.start(); setTimeout(() => { if (rec.state !== 'inactive') rec.stop() }, TALK); await over; stream.getTracks().forEach((t) => t.stop()); setM({ step: 'send' })
    const blob = new Blob(chunks, { type: rec.mimeType }), out: Extract<Mine, { step: 'done' }> = { step: 'done', url: URL.createObjectURL(blob), loud: 0, plain: '', told: '', err: '' }
    try {
      const d = (await new OfflineAudioContext(1, 1, 16000).decodeAudioData(await blob.arrayBuffer())).getChannelData(0); let x = 0; for (const v of d) x += v * v
      out.loud = Math.sqrt(x / Math.max(1, d.length))
      const sound = await blobToSound(blob); out.sound = sound; out.plain = await ask(sound); out.told = await ask(sound, HINT)
    } catch (e) { out.err = e instanceof Error ? e.message : String(e) }
    setM(out)
  }
  const done = m?.step === 'done' ? m : null, busy = !!m && !done
  const verdict = !done ? '' : done.err ? `خطا: ${done.err}` : done.loud < 0.002 ? 'صدایی از میکروفون نیامد؛ در تنظیمات مرورگر میکروفون دیگری را انتخاب کنید.' : !done.plain && !done.told ? 'صدا سالم به سرور رسید، ولی مدل چیزی ننوشت؛ ایراد از مدل صداست.' : !done.told ? 'مدل با متن راهنمای نامه چیزی ننوشت؛ مدل صدا را عوض کنید.' : 'همهٔ مسیر کار می‌کند. اگر متن زیر با گفتهٔ شما فرق زیادی دارد، مدل صدا برای فارسی دقیق نیست.'
  return <div className="ai-own-voice">
    <button type="button" className="ai-try" disabled={busy} onClick={() => void run()}>{busy ? <Loader2 size={15} className="animate-spin" aria-hidden /> : <Mic size={15} aria-hidden />} {m?.step === 'rec' ? 'هشت ثانیه صحبت کنید…' : m?.step === 'send' ? 'در حال نوشتن…' : 'آزمایش با صدای خودم'}</button>
    {done && <>
      <p role={done.err ? 'alert' : undefined}>{verdict}</p>
      {!done.err && <><p>متن ساده: «{done.plain || '—'}»</p><p>متن با راهنمای نامه: «{done.told || '—'}»</p></>}
      {done.sound && done.loud >= 0.002 && <Compare key={done.url} sound={done.sound} />}
      {done.url && <audio controls src={done.url} aria-label="صدای ضبط‌شده" />}
    </>}
  </div>
}

/** How long dictation takes on this very server: the same six seconds of speech three times, along the way every dictation goes. */
export function AiVoiceSpeed() {
  const [busy, setBusy] = useState(false), [goes, setGoes] = useState<Go[] | null>(null)
  const run = async () => {
    setBusy(true); const out: Go[] = []; setGoes([])
    try {
      const bytes = new Uint8Array(await (await fetch(sample)).arrayBuffer()); let bin = ''
      for (const b of bytes) bin += String.fromCharCode(b)
      const audio = btoa(bin)
      for (let i = 0; i < 3; i++) {
        const began = performance.now(), { data, error } = await supabase.functions.invoke('mission-ai', { body: { task: 'transcribe', payload: { audio, mime: 'audio/mp3', lang: 'fa' } } }), all = performance.now() - began
        const d = data as { available?: boolean; text?: string; ms?: number; error?: string; detail?: string } | null
        out.push({ all, model: d?.ms ?? null, text: d?.text ?? '', err: error ? 'سرور پاسخ نداد' : !d?.available ? 'تبدیل صدا روی سرور فعال نیست' : d.error ? d.detail ?? d.error : '' }); setGoes([...out])
        if (out[i].err) break
      }
    } catch { setGoes([...out, { all: 0, model: null, text: '', err: 'نمونهٔ صدا خوانده نشد' }]) }
    setBusy(false)
  }
  const good = (goes ?? []).filter((g) => !g.err), middle = (x: number[]) => x.sort((a, b) => a - b)[x.length >> 1], all = middle(good.map((g) => g.all)), model = middle(good.map((g) => g.model ?? g.all)), bad = goes?.find((g) => g.err)
  // which part is slow decides what helps: another model, or a better line to the server
  const word = all === undefined ? '' : model > 5000 ? 'کندی از سرویس مدل است، نه اینترنت شما؛ با دستور زیر مدل‌های دیگر را با همین صدا بسنجید.' : model > 2500 ? 'سرویس مدل متوسط است؛ با دستور زیر می‌توانید مدل‌های دیگر را بسنجید.' : all - model > 2500 ? 'مدل سریع است؛ بیشتر زمان در مسیر اینترنت تا سرور می‌گذرد.' : 'سریع است.'
  return (
    <div className="sec-msg" role="status">
      <OwnVoice />
      <button type="button" className="ai-try" disabled={busy} onClick={() => void run()}>{busy ? <Loader2 size={15} className="animate-spin" aria-hidden /> : <Gauge size={15} aria-hidden />} {busy ? 'در حال سنجش…' : 'سنجش سرعت تایپ صوتی'}</button>
      {goes && goes.length > 0 && <>
        <p>شش ثانیه گفتار نمونه: {goes.filter((g) => !g.err).map((g, i) => <span key={i}>{i > 0 && '، '}<b>{sec(g.all)}</b> ثانیه{g.model !== null && ` (مدل ${sec(g.model)})`}</span>)}{!busy && word && ` — ${word}`}</p>
        {goes[0].text && <p>متن نوشته‌شده: «{goes[0].text}» <small>(صدای نمونه ماشینی است و فقط سرعت را نشان می‌دهد؛ دقت را با صدای خودتان بسنجید.)</small></p>}
        {!busy && all !== undefined && model > 2500 && <code className="ai-cmd" dir="ltr">bash /opt/farin-src/deploy/server/ai-setup.sh voice-test</code>}
        {bad && <p role="alert">{bad.err}</p>}
      </>}
    </div>
  )
}
