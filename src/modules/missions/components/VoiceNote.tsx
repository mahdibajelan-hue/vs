import { useEffect, useRef, useState, type ReactNode } from 'react'
import { faNum } from '../lib/fa'
import type { VoiceInput } from './useSpeech'

/** What the microphone is doing, in one line: listening, how many pieces are still being written, or what went wrong, with a way to try again. */
export function VoiceNote({ speech, interim = '', idle = null }: { speech: VoiceInput; interim?: string; idle?: ReactNode }) {
  if (speech.error) return <span role="alert" style={{ color: speech.again ? 'var(--ms-bad)' : undefined }}>{speech.error}{speech.again && <button type="button" className="ms-btn ms-btn-sm mr-2" onClick={speech.again}>دوباره بنویس</button>}</span>
  if (interim) return <>{interim}</>
  const writing = speech.pending > 1 ? `در حال نوشتن ${faNum(speech.pending)} بخش از گفته‌ها…` : speech.pending ? 'در حال نوشتن گفته‌ها…' : ''
  if (speech.listening) return <span aria-live="polite">{writing ? `می‌شنوم؛ ${writing}` : 'می‌شنوم؛ با هر مکث کوتاه، متن نوشته می‌شود.'}</span>
  return writing || speech.state === 'transcribing' ? <span aria-live="polite">{writing || 'در حال نوشتن گفته‌ها…'}</span> : <>{idle}</>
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
