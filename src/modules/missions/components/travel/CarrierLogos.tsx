import { useEffect, useRef, useState } from 'react'
import { ImageUp, Loader2, Trash2 } from 'lucide-react'
import { loadCarrierLogos, removeCarrierLogo, uploadCarrierLogo } from '../../repo/travelRepo'
import { BRANDS } from './BoardingPass'

/** System admin: the logo of each carrier on the travel cards (PNG/SVG/WebP, up to 512 KB; a transparent background looks best). */
export function CarrierLogos() {
  const [logos, setLogos] = useState<Map<string, string>>(new Map())
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const target = useRef<string>('')
  useEffect(() => { loadCarrierLogos().then(setLogos) }, [])

  async function pick(file: File) {
    const code = target.current
    if (!/^image\/(png|svg\+xml|webp|jpeg)$/.test(file.type)) { setError('فقط تصویر PNG، SVG، WebP یا JPG.'); return }
    if (file.size > 512 * 1024) { setError('حجم لوگو حداکثر ۵۱۲ کیلوبایت باشد.'); return }
    setBusy(code); setError('')
    try { await uploadCarrierLogo(code, file); setLogos(await loadCarrierLogos()) } catch (e) { setError(e instanceof Error ? e.message : String(e)) } finally { setBusy(null) }
  }
  return (
    <div className="flex flex-col gap-3">
      {error && <p role="alert" className="text-[12px]" style={{ color: 'var(--ms-bad)' }}>{error}</p>}
      <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {BRANDS.map(({ brand: b }) => {
          const url = logos.get(b.code)
          return (
            <li key={b.code} className="flex items-center gap-2 rounded-xl p-2" style={{ border: '1px solid var(--ms-line)', background: 'var(--ms-panel-2)' }}>
              <span className="inline-flex h-10 w-16 shrink-0 items-center justify-center rounded-lg" style={{ background: url ? '#fff' : `linear-gradient(115deg, ${b.from}, ${b.to})` }}>
                {url ? <img src={url} alt={b.name} className="max-h-8 max-w-14 object-contain" /> : <b className="text-[11px] text-white" dir="ltr">{b.code}</b>}
              </span>
              <span className="min-w-0 flex-1 truncate text-[12.5px] font-bold">{b.name}</span>
              <button className="ms-btn ms-btn-sm" disabled={busy !== null} aria-label={`بارگذاری لوگوی ${b.name}`} onClick={() => { target.current = b.code; input.current?.click() }}>
                {busy === b.code ? <Loader2 size={13} className="animate-spin" aria-hidden /> : <ImageUp size={13} aria-hidden />} {url ? 'تعویض' : 'لوگو'}
              </button>
              {url && <button className="ms-btn ms-btn-ghost ms-btn-icon" disabled={busy !== null} aria-label={`حذف لوگوی ${b.name}`} onClick={async () => { setBusy(b.code); try { await removeCarrierLogo(b.code); setLogos(await loadCarrierLogos()) } finally { setBusy(null) } }}><Trash2 size={14} aria-hidden /></button>}
            </li>
          )
        })}
      </ul>
      <input ref={input} type="file" accept="image/png,image/svg+xml,image/webp,image/jpeg" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void pick(f) }} />
    </div>
  )
}
