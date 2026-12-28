import { useEffect, useState, useSyncExternalStore } from 'react'
import { Eye, Lock, X } from 'lucide-react'
import { leaveViewAs, viewAs, viewAsState } from '../../lib/viewAs'

/** always on screen in a tab opened «from his eyes»: whose eyes, that nothing is saved, and the way out */
export function ViewAsBar() {
  const s = useSyncExternalStore(viewAsState.subscribe, viewAsState.get)
  const [flash, setFlash] = useState(false)
  useEffect(() => { if (!s.refused) return; setFlash(true); const t = setTimeout(() => setFlash(false), 3500); return () => clearTimeout(t) }, [s.refused])
  if (!viewAs) return null
  if (s.phase === 'failed') return (
    <div dir="rtl" role="alert" style={{ position: 'fixed', inset: 0, zIndex: 100000, display: 'grid', placeItems: 'center', background: '#0b1020', color: '#e8ecff', padding: 24, textAlign: 'center' }}>
      <div style={{ maxWidth: 440, lineHeight: 2 }}>
        <h1 style={{ fontSize: 18, margin: '0 0 8px' }}>دیدن از چشم او باز نشد</h1>
        <p style={{ fontSize: 13.5, margin: '0 0 16px' }}>فقط مدیر سامانه می‌تواند این صفحه را باز کند، حساب فرد باید فعال باشد و حساب مدیران دیگر باز نمی‌شود. اگر همهٔ این‌ها درست است، به‌روزرسانی پایگاه داده هنوز روی سرور نصب نشده است.</p>
        <button onClick={leaveViewAs} style={{ minHeight: 40, padding: '0 20px', borderRadius: 10, border: 0, background: '#4f7cff', color: '#fff', font: 'inherit', fontWeight: 700, cursor: 'pointer' }}>بستن</button>
      </div>
    </div>
  )
  return (
    <>
      <div aria-hidden style={{ position: 'fixed', inset: 0, zIndex: 99998, pointerEvents: 'none', boxShadow: 'inset 0 0 0 3px #f0a836' }} />
      <div dir="rtl" role="status" style={{ position: 'fixed', bottom: 14, left: 14, zIndex: 99999, display: 'flex', alignItems: 'center', gap: 10, maxWidth: 'calc(100vw - 28px)', padding: '7px 8px 7px 14px', paddingInlineStart: 14, borderRadius: 14, background: flash ? '#7a1d1d' : '#2a1c04', color: '#ffe7bd', border: '1px solid #f0a836', boxShadow: '0 14px 34px -10px rgba(0,0,0,.6)', fontSize: 12.5, transition: 'background-color 180ms ease-out' }}>
        {flash ? <Lock size={15} aria-hidden style={{ flexShrink: 0 }} /> : <Eye size={15} aria-hidden style={{ flexShrink: 0 }} />}
        <span style={{ lineHeight: 1.7 }}>{flash ? 'انجام نشد: در این حالت چیزی ثبت یا ارسال نمی‌شود.' : <>سامانه از چشم <b>{s.name || '…'}</b> · فقط دیدن</>}</span>
        <button onClick={leaveViewAs} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, minHeight: 32, padding: '0 12px', borderRadius: 10, border: 0, background: '#f0a836', color: '#241700', font: 'inherit', fontWeight: 800, cursor: 'pointer', flexShrink: 0 }}><X size={13} aria-hidden /> بستن</button>
      </div>
    </>
  )
}
