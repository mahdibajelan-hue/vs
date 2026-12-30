import { useState } from 'react'
import { Gauge, Loader2 } from 'lucide-react'
import { supabase } from '../../lib/supabaseClient'
import sample from './voice-sample.mp3?url'

const sec = (ms: number) => (ms / 1000).toLocaleString('fa-IR', { maximumFractionDigits: 1, minimumFractionDigits: 1 })
interface Go { /** there and back */ all: number; /** the model alone */ model: number | null; text: string; err: string }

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
