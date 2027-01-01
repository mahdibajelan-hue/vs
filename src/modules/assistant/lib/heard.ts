/** What the microphone hears while a question is spoken. The voice code writes it, Avid's medallion reads it: lit while somebody speaks, dark in a pause. */
let level: number | null = null
/** null: nobody is listening */
export const hears = (v: number | null): void => { level = v }
export const heard = (): number | null => level

/** the light the medallion gives while the projection hangs in the air, 0..1 */
let glow = 0
export const shines = (v: number): void => { glow = v }
export const shining = (): number => glow

/** how long a voice still counts after its last sound: shorter gaps are between two words */
const HOLD_MS = 320
/** the quietest moment of this last while is the noise of the room: a voice has gaps, a fan has none */
const ROOM_MS = 1600
/** tells a voice from the noise of the room, which it learns while listening; takes the loudness (rms, 0..1) and gives 0 in silence, .25..1 in speech */
export function voiceGate(): (rms: number, now: number) => number {
  let last = -1e9, past: { at: number; v: number }[] = []
  return (rms, now) => {
    past = past.filter((p) => now - p.at < ROOM_MS && p.v < rms); past.push({ at: now, v: rms })
    const floor = Math.min(.03, past[0].v); if (rms > Math.max(.011, floor * (now - last < HOLD_MS ? 1.7 : 2.6))) last = now
    return now - last < HOLD_MS ? Math.max(.25, Math.min(1, .25 + Math.sqrt(Math.max(0, rms - floor)) * 2.1)) : 0
  }
}

/** measures a microphone that is already open, and tells the medallion too; the sound goes nowhere */
export function meterOf(stream: MediaStream, onLevel: (v: number) => void): () => void {
  let ctx: AudioContext | null = null, timer = 0, n = 0
  try {
    ctx = new AudioContext(); const a = ctx.createAnalyser(), buf = new Float32Array(1024), gate = voiceGate(); a.fftSize = 1024; ctx.createMediaStreamSource(stream).connect(a)
    timer = window.setInterval(() => { a.getFloatTimeDomainData(buf); let s = 0; for (const v of buf) s += v * v; const v = gate(Math.sqrt(s / buf.length), performance.now()); hears(v); if (n++ % 2 === 0) onLevel(v) }, 45)
  } catch { /* only the picture of the sound */ }
  return () => { window.clearInterval(timer); void ctx?.close().catch(() => undefined) }
}
