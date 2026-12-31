import { useEffect, useRef, useState } from 'react'
import { Loader2, Play, RotateCcw, Square } from 'lucide-react'
import { hasMoney, partsOf } from './lib/speech'
import { useAssistant, type Turn } from './store'
import type { Speech } from './useSpeech'

/** «حالت خودرو»: one answer at a time, at most three sentences, read aloud by itself; the rest is offered with one large button and stays for later */
export function CarView({ t, out }: { t: Turn | undefined; out: Speech }) {
  const [at, setAt] = useState(0), [money, setMoney] = useState(false), ask = useAssistant((s) => s.ask), busy = useAssistant((s) => s.busy), told = useRef('')
  const parts = t?.reply ? partsOf(t.reply) : t?.error ? [t.error] : [], text = parts[at] ?? '', key = `${t?.id}/${at}`, more = at < parts.length - 1, hold = hasMoney(text) && !money, { say, can } = out
  useEffect(() => { setAt(0); setMoney(false) }, [t?.id])
  useEffect(() => { if (can && text && !hold && told.current !== key) { told.current = key; void say(key, more ? `${text} ادامه بدهم؟` : text) } }, [can, text, hold, key, say, more])
  // the screen stays on while driving
  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null, gone = false
    const take = () => { if (document.visibilityState === 'visible') void (navigator as unknown as { wakeLock?: { request: (k: 'screen') => Promise<{ release: () => Promise<void> }> } }).wakeLock?.request('screen').then((l) => { if (gone) void l.release(); else lock = l }, () => undefined) }
    take(); document.addEventListener('visibilitychange', take); return () => { gone = true; document.removeEventListener('visibilitychange', take); void lock?.release().catch(() => undefined) }
  }, [])
  if (!t) return <div className="fa-car"><p className="fa-big">دکمه را بزنید و بپرسید.</p><p className="fa-notes">جواب کوتاه خوانده می‌شود و جزئیات برای بعد می‌ماند. هنگام رانندگی به صفحه نگاه نکنید.</p></div>
  if (!t.reply && !t.error) return <div className="fa-car"><p className="fa-wait" role="status"><Loader2 className="animate-spin" aria-hidden />در حال خواندن داده‌ها</p></div>
  const on = out.on === key
  return (
    <div className="fa-car">
      <p className="fa-notes">{t.q}</p>
      <p className="fa-big" role={t.error ? 'alert' : undefined}>{text}</p>
      {t.reply && t.reply.choices.length > 0 ? <div className="fa-large">{t.reply.choices.slice(0, 4).map((c) => <button key={c.id} type="button" disabled={busy} onClick={() => { out.ready(); void ask(`${t.q} (${c.name})`, t.channel, { plan: { ...(t.plan as NonNullable<Turn['plan']>), choices: undefined, projects: [c.id], all: false } }) }}>{c.name}</button>)}</div>
        : <div className="fa-large">
          {hold && can && <button type="button" onClick={() => { out.ready(); setMoney(true) }}><Play aria-hidden />مبلغ دارد؛ بلند بخوان</button>}
          {more && <button type="button" className="is-main" onClick={() => { out.ready(); setAt(at + 1) }}>ادامه بده</button>}
          {can && !hold && <button type="button" onClick={() => { out.ready(); if (on) out.stop(); else void say(key, more ? `${text} ادامه بدهم؟` : text) }}>{on ? <Square aria-hidden /> : <RotateCcw aria-hidden />}{on ? 'ساکت' : 'دوباره بخوان'}</button>}
        </div>}
      {!can && <p className="fa-notes">صدای فارسی هنوز آماده نیست؛ جواب فقط نوشته می‌شود.</p>}
    </div>
  )
}
