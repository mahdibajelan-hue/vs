import { useCallback, useEffect, useRef, useState } from 'react'
import { transcribeViaGateway } from '../missions/ai/gatewayProvider'
import { blobToSound } from '../missions/lib/wav'

/** the longest question that is recorded */
const MAX_MS = 45_000
/**
 * One spoken question: press, speak, press again. The recording goes to Farin's own server (never to the browser's maker, as the browser's recogniser
 * would send it), comes back as text and is not kept. `level` 0..1 is what the microphone hears now.
 */
export function useAskVoice(onText: (t: string) => void, hint: () => string) {
  const [state, setState] = useState<'idle' | 'hearing' | 'writing'>('idle'), [error, setError] = useState(''), [level, setLevel] = useState(0)
  const rec = useRef<MediaRecorder | null>(null), drop = useRef(false), press = useRef(0), cb = useRef({ onText, hint }); cb.current = { onText, hint }
  const can = typeof window !== 'undefined' && window.isSecureContext && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined'
  const stop = useCallback((cancel = false) => { press.current++; drop.current = cancel; if (rec.current?.state === 'recording') rec.current.stop(); else setState((s) => (s === 'hearing' ? 'idle' : s)) }, [])
  useEffect(() => () => { press.current++; drop.current = true; if (rec.current?.state === 'recording') rec.current.stop() }, [])
  const start = useCallback(async () => {
    const mine = ++press.current; setError(''); setState('hearing'); drop.current = false
    let stream: MediaStream
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }) } catch {
      if (press.current === mine) { setState('idle'); setError('اجازهٔ میکروفون داده نشد؛ آن را در تنظیمات مرورگر برای این سایت باز کنید.') }
      return
    }
    if (press.current !== mine) { stream.getTracks().forEach((t) => t.stop()); return }
    const r = new MediaRecorder(stream), parts: Blob[] = [], limit = window.setTimeout(() => stop(), MAX_MS); rec.current = r
    let ctx: AudioContext | null = null, timer = 0
    try {
      ctx = new AudioContext(); const ear = ctx.createAnalyser(), buf = new Uint8Array(512); ear.fftSize = 512; ctx.createMediaStreamSource(stream).connect(ear)
      timer = window.setInterval(() => { ear.getByteTimeDomainData(buf); let s = 0; for (const v of buf) s += (v - 128) ** 2; setLevel(Math.min(1, Math.sqrt(s / buf.length) / 28)) }, 90)
    } catch { /* only the picture of the sound */ }
    r.ondataavailable = (e) => { if (e.data.size) parts.push(e.data) }
    r.onstop = async () => {
      window.clearTimeout(limit); window.clearInterval(timer); void ctx?.close().catch(() => undefined); stream.getTracks().forEach((t) => t.stop()); setLevel(0); rec.current = null
      const cancelled = drop.current, blob = new Blob(parts, { type: r.mimeType })
      if (cancelled || blob.size < 1500) { setState('idle'); if (!cancelled) setError('صدایی ضبط نشد؛ دکمه را بزنید و پس از روشن‌شدن آن صحبت کنید.'); return }
      setState('writing')
      try {
        const text = await transcribeViaGateway(await blobToSound(blob), { hint: cb.current.hint(), place: 'assistant' })
        if (text) cb.current.onText(text); else setError('گفتار شنیده نشد؛ دوباره و کمی بلندتر بپرسید.')
      } catch (e) { const t = e instanceof Error ? e.message : ''; setError(/سهم امروز|سقف مصرف|فعال نیست/.test(t) ? t.replace(/^\w+: /, '').slice(0, 200) : 'گفتار نوشته نشد؛ دوباره بپرسید یا سؤال را بنویسید.') }
      setState('idle')
    }
    r.start()
  }, [stop])
  return { can, state, error, level, start, stop }
}
