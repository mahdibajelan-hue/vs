import { Car, MessageCircle, VolumeX } from 'lucide-react'
import { SoundSettings } from './SoundSettings'
import { useSound, type Mode, type Speech, type Who } from './useSpeech'

export const MODE_FA: Record<Mode, string> = { normal: 'عادی', car: 'خودرو', meeting: 'جلسه' }
const WAYS: { k: Mode; icon: typeof Car; what: string }[] = [
  { k: 'normal', icon: MessageCircle, what: 'پاسخ کامل نوشته می‌شود و خلاصهٔ آن خوانده می‌شود.' },
  { k: 'car', icon: Car, what: 'پاسخ کوتاه و درشت است، خودش خوانده می‌شود و ادامه‌اش با یک دکمه می‌آید.' },
  { k: 'meeting', icon: VolumeX, what: 'بی‌صداست: چیزی نمی‌خواند و میکروفون هم خاموش است؛ پرسش را بنویسید.' },
]
/** how the assistant behaves and how it sounds, in one place; `onMode` is told before the change, so that a voice in progress can be stopped */
export function Settings({ who, out, aloud, onMode }: { who: Who; out: Speech; /** reading the answers by itself, where that can be turned off */ aloud?: { on: boolean; set: (v: boolean) => void }; onMode: () => void }) {
  const { mode, setMode } = useSound()
  return (
    <div className="fa-set">
      <h2 id="fa-way">حالت دستیار</h2>
      <div className="fa-ways" role="group" aria-labelledby="fa-way">{WAYS.map(({ k, icon: Icon }) => <button key={k} type="button" aria-pressed={mode === k} onClick={() => { if (k === mode) return; out.ready(); onMode(); setMode(k) }}><Icon size={18} aria-hidden /><b>{MODE_FA[k]}</b></button>)}</div>
      <p className="fa-notes" role="status">{WAYS.find((w) => w.k === mode)?.what}</p>
      {aloud && mode === 'normal' && <label className="fa-aloud"><input type="checkbox" checked={aloud.on} onChange={(e) => aloud.set(e.target.checked)} />پاسخ‌ها خودبه‌خود بلند خوانده شود</label>}
      <SoundSettings out={out} first={who} />
    </div>
  )
}
