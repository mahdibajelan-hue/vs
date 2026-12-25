import { useEffect, useRef, useState } from 'react'
import { Camera, ScanLine, X } from 'lucide-react'

type Detector = { detect: (v: HTMLVideoElement) => Promise<{ rawValue: string }[]> }
/** Reads a code from the camera picture: the browser's own reader where there is one (QR and bar codes), otherwise jsQR (QR only — iPhones). */
async function reader(): Promise<(v: HTMLVideoElement) => Promise<string>> {
  const Det = (window as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => Detector }).BarcodeDetector
  if (Det) { try { const d = new Det({ formats: ['qr_code', 'code_128'] }); return async (v) => (await d.detect(v).catch(() => []))[0]?.rawValue ?? '' } catch { /* formats not known here */ } }
  const { default: jsQR } = await import('jsqr')
  const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true })
  return async (v) => {
    if (!g || !v.videoWidth) return ''
    const k = Math.min(1, 640 / v.videoWidth); c.width = v.videoWidth * k; c.height = v.videoHeight * k
    g.drawImage(v, 0, 0, c.width, c.height)
    return jsQR(g.getImageData(0, 0, c.width, c.height).data, c.width, c.height)?.data ?? ''
  }
}

/** One box for a hand scanner (types the code and Enter), the keyboard, and the phone's camera. */
export function ScanBar({ onCode, placeholder = 'برچسب را اسکن کنید یا کد کالا را بنویسید' }: { onCode: (text: string) => void; placeholder?: string }) {
  const [text, setText] = useState(''), [cam, setCam] = useState(false), [bad, setBad] = useState(false)
  const video = useRef<HTMLVideoElement>(null), done = useRef(onCode)
  useEffect(() => { done.current = onCode })
  useEffect(() => {
    if (!cam) return
    let stop = false, stream: MediaStream | null = null
    void (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } })
        const v = video.current
        if (stop || !v) { stream.getTracks().forEach((t) => t.stop()); return }
        v.srcObject = stream; await v.play()
        const read = await reader()
        while (!stop) { const r = await read(v); if (r && !stop) { setCam(false); done.current(r); break } await new Promise((x) => setTimeout(x, 200)) }
      } catch { if (!stop) { setCam(false); setBad(true) } }
    })()
    return () => { stop = true; stream?.getTracks().forEach((t) => t.stop()) }
  }, [cam])
  const go = () => { const t = text.trim(); if (t) { setText(''); onCode(t) } }
  return (
    <div className="mt-scan no-print">
      <form onSubmit={(e) => { e.preventDefault(); go() }}>
        <ScanLine size={17} aria-hidden />
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder={placeholder} aria-label="اسکن یا کد کالا" autoComplete="off" />
        <button type="button" className="im-btn im-btn-sm" onClick={() => { setBad(false); setCam((x) => !x) }}>{cam ? <X size={14} /> : <Camera size={14} />} {cam ? 'بستن دوربین' : 'دوربین'}</button>
      </form>
      {bad && <p className="mt-warn-line" role="status">دوربین باز نشد؛ اجازهٔ دوربین را در مرورگر بدهید یا کد را بنویسید.</p>}
      {cam && <video ref={video} muted playsInline />}
    </div>
  )
}
