import { useEffect, useRef, useState, type ReactNode } from 'react'
import { faNum } from '../lib/fa'
import type { VoiceInput } from './useSpeech'

/** Who writes the words down, and «متن خوب نیست؟»: the other way of writing down speech, kept for this device */
export function VoiceSwap({ speech, className = 'ms-btn ms-btn-sm mr-2' }: { speech: VoiceInput; className?: string }) {
  return <span className="voice-by">
    تایپ صوتی با <b>{speech.engine === 'browser' ? 'مرورگر' : 'هوش مصنوعی سرور'}</b>
    {speech.swap && <button type="button" className={className} onClick={speech.swap}>{speech.engine === 'browser' ? 'متن خوب نیست؟ با سرور بنویس' : 'متن خوب نیست؟ با مرورگر بنویس'}</button>}
  </span>
}

/** What the microphone is doing, in one line: listening, how many pieces are still being written, or what went wrong, with a way to try again. */
export function VoiceNote({ speech, interim = '', idle = null }: { speech: VoiceInput; interim?: string; idle?: ReactNode }) {
  if (speech.error) return <span role="alert" style={{ color: speech.again ? 'var(--ms-bad)' : undefined }}>{speech.error}{speech.again && <button type="button" className="ms-btn ms-btn-sm mr-2" onClick={speech.again}>دوباره بنویس</button>}{!speech.again && <VoiceSwap speech={speech} />}</span>
  if (interim) return <>{interim} <VoiceSwap speech={speech} /></>
  const writing = speech.pending > 1 ? `در حال نوشتن ${faNum(speech.pending)} بخش از گفته‌ها…` : speech.pending ? 'در حال نوشتن گفته‌ها…' : ''
  if (speech.listening) return <span aria-live="polite">{writing ? `می‌شنوم؛ ${writing}` : speech.engine === 'browser' ? 'می‌شنوم؛ هم‌زمان نوشته می‌شود.' : 'می‌شنوم؛ با هر مکث کوتاه، متن نوشته می‌شود.'}<VoiceSwap speech={speech} /></span>
  return writing || speech.state === 'transcribing' ? <span aria-live="polite">{writing || 'در حال نوشتن گفته‌ها…'}</span> : <>{idle}{speech.box && <> <VoiceSwap speech={speech} /></>}</>
}

/** Saving while something said is not written yet: `wait()` stops the microphone and answers true, and `act` runs once the last words are in their box.
 * If a piece could not be written, nothing is saved: the person sees the message and tries that piece again, or saves without it. */
export function useAfterVoice(speech: VoiceInput, act: () => void): { wait: () => boolean; waiting: boolean } {
  const [waiting, setWaiting] = useState(false), run = useRef(act)
  useEffect(() => { run.current = act })
  const { busy } = speech, stuck = !!speech.again
  useEffect(() => { if (!waiting || busy) return; setWaiting(false); if (!stuck) run.current() }, [waiting, busy, stuck])
  return { waiting, wait: () => { if (!speech.busy) return false; speech.stop(); setWaiting(true); return true } }
}
