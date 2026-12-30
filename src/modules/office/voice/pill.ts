import { useVoice } from './useVoice'

/**
 * A recording never runs unseen: while the panel is not on the screen, a small bar with the time and the two buttons stays at the bottom of the
 * page, on whichever page of the app the person is.
 */
let shown = 0, bar: HTMLElement | null = null, text: HTMLElement, hold: HTMLButtonElement
const fa = (s: string) => s.replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d])
function paint() {
  const l = useVoice.getState().live
  if (!l || shown > 0) { bar?.remove(); bar = null; return }
  if (!bar) {
    bar = document.createElement('div'); bar.className = 'vc-pill'; bar.dir = 'rtl'; bar.setAttribute('role', 'region'); bar.setAttribute('aria-label', 'ضبط جلسه در جریان است')
    bar.style.cssText = 'position:fixed;z-index:9000;inset-inline-start:16px;bottom:calc(16px + env(safe-area-inset-bottom));display:flex;align-items:center;gap:10px;padding:8px 14px;border-radius:12px;background:#7f1d1d;color:#fff;font:800 13px Vazirmatn,sans-serif;box-shadow:0 10px 28px rgb(2 6 23/.35)'
    text = document.createElement('span'); hold = document.createElement('button'); const end = document.createElement('button')
    for (const b of [hold, end]) { b.type = 'button'; b.style.cssText = 'min-height:36px;padding:0 12px;border-radius:8px;border:1px solid rgb(255 255 255/.4);background:transparent;color:#fff;font:inherit;cursor:pointer' }
    end.textContent = 'پایان ضبط'; hold.onclick = () => useVoice.getState().pause(); end.onclick = () => void useVoice.getState().stop(); bar.append(text, hold, end); document.body.append(bar)
  }
  const s = Math.floor(l.ms / 1000), p = (n: number) => String(n).padStart(2, '0')
  text.textContent = `${l.paused ? 'ضبط جلسه متوقف است' : 'جلسه در حال ضبط است'}  ${fa(`${s >= 3600 ? `${Math.floor(s / 3600)}:` : ''}${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}`)}`; hold.textContent = l.paused ? 'ادامه' : 'توقف موقت'
}
useVoice.subscribe((a, b) => { if (a.live !== b.live) paint() })
/** the panel is on the screen; the answer is called when it leaves */
export function panelShown() { shown++; paint(); return () => { shown--; paint() } }
